from __future__ import annotations

import hashlib
import json
import math
import uuid
from dataclasses import dataclass
from datetime import timedelta, timezone
from decimal import Decimal, ROUND_CEILING

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.package_sizes import UNSPECIFIED, normalize_package_size
from app.models.base import utcnow
from app.models.delivery import DeliveryModeConfig, DeliveryQuote, DispatchPolicy
from app.models.enums import DeliveryMode, DeliveryPriority, DeliveryQuoteStatus
from app.models.product import Product
from app.models.vendor import Vendor
from app.schemas.delivery import (
    DeliveryOptionOut,
    DeliveryOptionsOut,
    DeliveryQuoteCreate,
    DeliveryQuoteOut,
    UnavailableDeliveryOptionOut,
)
from app.schemas.order import OrderCreate
from app.services import delivery_config_service, delivery_eligibility_service, rider_service
from app.services.delivery_eligibility_service import PackageLoad


class QuoteError(ValueError):
    pass


@dataclass(frozen=True)
class BoundQuote:
    quote: DeliveryQuote


def _mode_snapshot(config: DeliveryModeConfig) -> dict:
    return {
        "mode": config.mode.value,
        "label": config.label,
        "description": config.description,
        "version": config.version,
        "base_fee_pesewas": config.base_fee_pesewas,
        "per_km_fee_pesewas": config.per_km_fee_pesewas,
        "minimum_fee_pesewas": config.minimum_fee_pesewas,
        "partner_share_bps": config.partner_share_bps,
        "max_distance_km": config.max_distance_km,
        "max_weight_kg": config.max_weight_kg,
        "max_item_count": config.max_item_count,
        "max_order_value_pesewas": config.max_order_value_pesewas,
        "average_speed_kmh": config.average_speed_kmh,
        "pickup_buffer_minutes": config.pickup_buffer_minutes,
        "allowed_package_sizes": list(config.allowed_package_sizes),
        "zones": [
            {
                "label": zone.label,
                "radius_km": zone.radius_km,
                "wave_size": zone.wave_size,
                "offer_timeout_seconds": zone.offer_timeout_seconds,
                "sort_order": zone.sort_order,
            }
            for zone in sorted(config.zones, key=lambda item: item.sort_order)
        ],
    }


def _policy_snapshot(policy: DispatchPolicy) -> dict:
    return {
        "version": policy.version,
        "is_enabled": policy.is_enabled,
        "service_fee_pesewas": policy.service_fee_pesewas,
        "location_max_age_seconds": policy.location_max_age_seconds,
        "location_min_interval_seconds": policy.location_min_interval_seconds,
        "active_job_limit": policy.active_job_limit,
        "max_dispatch_seconds": policy.max_dispatch_seconds,
        "quote_ttl_seconds": policy.quote_ttl_seconds,
        "delivery_pin_ttl_seconds": policy.delivery_pin_ttl_seconds,
        "ranking_weights": dict(policy.ranking_weights),
        "priority_rules": {key: dict(value) for key, value in policy.priority_rules.items()},
        "recommendation_strategy": policy.recommendation_strategy,
    }


def _product_snapshot(product: Product, quantity: int) -> dict:
    return {
        "product_id": str(product.id),
        "quantity": quantity,
        "unit_price_pesewas": product.price_pesewas,
        "product_name": product.name,
        "weight_kg": product.weight_kg,
        "package_size": (product.package_size or "unspecified").strip().casefold(),
        "is_fragile": bool(product.is_fragile),
    }


def _request_snapshot(
    *,
    vendor: Vendor,
    products: list[tuple[Product, int]],
    payload: DeliveryQuoteCreate,
    mode_config: DeliveryModeConfig,
    policy: DispatchPolicy,
) -> dict:
    return {
        "vendor_id": str(vendor.id),
        "items": [_product_snapshot(product, quantity) for product, quantity in products],
        "delivery_address": payload.delivery_address,
        "delivery_notes": payload.delivery_notes,
        "delivery_latitude": payload.delivery_latitude,
        "delivery_longitude": payload.delivery_longitude,
        "building_name": payload.building_name,
        "building_reference": payload.building_reference,
        "compound_name": payload.compound_name,
        "unit_number": payload.unit_number,
        "floor": payload.floor,
        "entrance": payload.entrance,
        "destination_landmark": payload.destination_landmark,
        "location_confirmed": payload.location_confirmed,
        "pickup": {
            "address": vendor.address,
            "latitude": vendor.pickup_latitude,
            "longitude": vendor.pickup_longitude,
            "landmark": vendor.pickup_landmark,
            "instructions": vendor.pickup_instructions,
            "building_reference": vendor.building_reference,
        },
        "mode_config": _mode_snapshot(mode_config),
        "dispatch_policy": _policy_snapshot(policy),
    }


def _fingerprint(snapshot: dict) -> str:
    identity = {key: value for key, value in snapshot.items() if key not in {"mode_config", "dispatch_policy"}}
    encoded = json.dumps(identity, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()
    return hashlib.sha256(encoded).hexdigest()


def _load_from_products(products: list[tuple[Product, int]]) -> PackageLoad:
    weights = [product.weight_kg * quantity for product, quantity in products if product.weight_kg is not None]
    known_weights = all(product.weight_kg is not None for product, _ in products)
    sizes = tuple(sorted({normalize_package_size(product.package_size) for product, _ in products}))
    return PackageLoad(
        item_count=sum(quantity for _, quantity in products),
        weight_kg=sum(weights) if known_weights else None,
        package_sizes=sizes,
        is_fragile=any(product.is_fragile for product, _ in products),
        has_unknown_attributes=not known_weights
        or any(normalize_package_size(product.package_size) == UNSPECIFIED for product, _ in products),
    )


def _load_from_snapshot(snapshot: dict) -> PackageLoad:
    items = snapshot["items"]
    known_weights = all(item["weight_kg"] is not None for item in items)
    return PackageLoad(
        item_count=sum(item["quantity"] for item in items),
        weight_kg=sum(item["weight_kg"] * item["quantity"] for item in items) if known_weights else None,
        package_sizes=tuple(sorted({normalize_package_size(item["package_size"]) for item in items})),
        is_fragile=any(item["is_fragile"] for item in items),
        has_unknown_attributes=not known_weights
        or any(normalize_package_size(item["package_size"]) == UNSPECIFIED for item in items),
    )


def _validate_vendor_and_products(db: Session, payload: DeliveryQuoteCreate) -> tuple[Vendor, list[tuple[Product, int]]]:
    vendor = db.scalar(select(Vendor).where(Vendor.id == payload.vendor_id))
    if not vendor or not vendor.is_active:
        raise QuoteError("Vendor is not available")
    if vendor.pickup_latitude is None or vendor.pickup_longitude is None:
        raise QuoteError("This vendor has not configured a pickup location")
    if payload.delivery_latitude is None or payload.delivery_longitude is None:
        raise QuoteError("Confirm an approximate delivery location before choosing a mode")
    if payload.delivery_latitude == 0 and payload.delivery_longitude == 0:
        raise QuoteError("A real delivery location is required")
    product_ids = [item.product_id for item in payload.items]
    if len(product_ids) != len(set(product_ids)):
        raise QuoteError("A product can only appear once per quote")
    products_by_id = {
        product.id: product
        for product in db.scalars(select(Product).where(Product.id.in_(product_ids)).order_by(Product.id)).all()
    }
    products: list[tuple[Product, int]] = []
    for item in sorted(payload.items, key=lambda value: str(value.product_id)):
        product = products_by_id.get(item.product_id)
        if not product or product.vendor_id != vendor.id:
            raise QuoteError("Every item must belong to the selected vendor")
        if not product.is_active or not product.is_available:
            raise QuoteError(f"{product.name} is not available")
        if product.stock_quantity is not None and product.stock_quantity < item.quantity:
            raise QuoteError(f"Not enough stock for {product.name}")
        products.append((product, item.quantity))
    return vendor, products


def create_quote_options(
    db: Session,
    *,
    customer_id: uuid.UUID,
    payload: DeliveryQuoteCreate,
    commit: bool = True,
) -> DeliveryOptionsOut:
    vendor, products = _validate_vendor_and_products(db, payload)
    policy = delivery_config_service.get_policy(db)
    if not policy.is_enabled:
        raise QuoteError("Delivery is temporarily unavailable")
    modes = delivery_config_service.get_modes(db)
    load = _load_from_products(products)
    subtotal = sum(product.price_pesewas * quantity for product, quantity in products)
    now = utcnow()
    options: list[DeliveryOptionOut] = []
    unavailable: list[UnavailableDeliveryOptionOut] = []
    for config in modes:
        if not config.is_active:
            unavailable.append(UnavailableDeliveryOptionOut(mode=config.mode, label=config.label, reasons=["This mode is disabled"]))
            continue
        distance = rider_service.haversine_km(
            from_latitude=vendor.pickup_latitude,
            from_longitude=vendor.pickup_longitude,
            to_latitude=payload.delivery_latitude,
            to_longitude=payload.delivery_longitude,
        )
        reasons = delivery_eligibility_service.mode_limit_reasons(
            mode_config=config,
            distance_km=distance,
            subtotal_pesewas=subtotal,
            load=load,
        )
        partner_count = 0
        if not reasons:
            partner_count = delivery_eligibility_service.count_available_partners(
                db,
                mode_config=config,
                policy=policy,
                pickup_latitude=vendor.pickup_latitude,
                pickup_longitude=vendor.pickup_longitude,
                load=load,
            )
            if partner_count == 0:
                reasons.append("No eligible partners are currently available")
        if reasons:
            unavailable.append(UnavailableDeliveryOptionOut(mode=config.mode, label=config.label, reasons=reasons))
            continue

        snapshot = _request_snapshot(vendor=vendor, products=products, payload=payload, mode_config=config, policy=policy)
        priority_rule = policy.priority_rules.get(payload.priority.name, {})
        route_fee = config.base_fee_pesewas + math.ceil(distance * config.per_km_fee_pesewas)
        delivery_fee = max(config.minimum_fee_pesewas, route_fee)
        delivery_fee = int((Decimal(delivery_fee) * Decimal(str(priority_rule.get("fee_multiplier", 1)))).quantize(Decimal("1"), rounding=ROUND_CEILING))
        partner_compensation = delivery_fee * config.partner_share_bps // 10_000
        pickup_eta = config.pickup_buffer_minutes
        delivery_eta = max(
            pickup_eta,
            pickup_eta + math.ceil(distance / config.average_speed_kmh * 60) + int(priority_rule.get("eta_extra_minutes", 0)),
        )
        limitations = []
        if load.has_unknown_attributes:
            limitations.append("Some package attributes are unspecified; the partner must confirm the load before pickup")
        if load.is_fragile and config.mode != DeliveryMode.DRIVE:
            limitations.append("Fragile items require careful handling")
        same_building = bool(
            delivery_eligibility_service.normalise_building_reference(vendor.building_reference)
            and delivery_eligibility_service.normalise_building_reference(vendor.building_reference)
            == delivery_eligibility_service.normalise_building_reference(payload.building_reference)
        )
        if same_building:
            limitations.append("Same-building reference confirmed; GPS distance is still used for pricing")
        quote = DeliveryQuote(
            customer_id=customer_id,
            vendor_id=vendor.id,
            mode=config.mode,
            priority=payload.priority,
            status=DeliveryQuoteStatus.ACTIVE,
            expires_at=now + timedelta(seconds=policy.quote_ttl_seconds),
            config_version=config.version,
            policy_version=policy.version,
            fingerprint=_fingerprint(snapshot),
            request_snapshot=snapshot,
            distance_km=round(distance, 3),
            pickup_eta_minutes=pickup_eta,
            delivery_eta_minutes=delivery_eta,
            delivery_fee_pesewas=delivery_fee,
            service_fee_pesewas=policy.service_fee_pesewas,
            partner_compensation_pesewas=partner_compensation,
            platform_delivery_margin_pesewas=delivery_fee - partner_compensation,
            available_partner_count=partner_count,
            limitations=limitations,
            pricing_breakdown={
                "base_fee_pesewas": config.base_fee_pesewas,
                "distance_fee_pesewas": math.ceil(distance * config.per_km_fee_pesewas),
                "minimum_fee_pesewas": config.minimum_fee_pesewas,
                "priority_multiplier": priority_rule.get("fee_multiplier", 1),
                "distance_method": "haversine_estimate",
                "partner_share_bps": config.partner_share_bps,
            },
        )
        db.add(quote)
        db.flush()
        options.append(DeliveryOptionOut(
            quote_id=quote.id,
            vendor_id=quote.vendor_id,
            mode=config.mode,
            label=config.label,
            description=config.description,
            delivery_fee_pesewas=quote.delivery_fee_pesewas,
            service_fee_pesewas=quote.service_fee_pesewas,
            partner_compensation_pesewas=quote.partner_compensation_pesewas,
            estimated_pickup_minutes=quote.pickup_eta_minutes,
            estimated_delivery_minutes=quote.delivery_eta_minutes,
            distance_km=quote.distance_km,
            available_partner_count=quote.available_partner_count,
            available=True,
            recommended=False,
            limitations=quote.limitations,
            pricing_breakdown=quote.pricing_breakdown,
            expires_at=quote.expires_at,
        ))
    if commit:
        db.commit()
    else:
        db.flush()
    if not options:
        return DeliveryOptionsOut(options=[], unavailable=unavailable, recommendation_reason=None)

    strategy = policy.recommendation_strategy
    if strategy == "price_then_eta":
        recommended = min(options, key=lambda option: (option.delivery_fee_pesewas, option.estimated_delivery_minutes))
        reason = "Lowest price among currently available modes"
    elif strategy == "balanced":
        recommended = min(options, key=lambda option: (option.estimated_delivery_minutes * option.delivery_fee_pesewas, option.delivery_fee_pesewas))
        reason = "Best balance of delivery time and price"
    else:
        recommended = min(options, key=lambda option: (option.estimated_delivery_minutes, option.delivery_fee_pesewas))
        reason = "Fastest currently available mode"
    if load.is_fragile and any(option.mode == DeliveryMode.DRIVE for option in options):
        recommended = next(option for option in options if option.mode == DeliveryMode.DRIVE)
        reason = "Drive is recommended for fragile items"
    for option in options:
        option.recommended = option.quote_id == recommended.quote_id
    return DeliveryOptionsOut(options=options, unavailable=unavailable, recommendation_reason=reason)


def _snapshot_for_order_payload(vendor: Vendor, products: list[tuple[Product, int]], payload: OrderCreate, mode_config: DeliveryModeConfig, policy: DispatchPolicy) -> dict:
    quote_payload = DeliveryQuoteCreate(
        vendor_id=payload.vendor_id,
        items=payload.items,
        delivery_address=payload.delivery_address,
        delivery_notes=payload.delivery_notes,
        delivery_latitude=payload.delivery_latitude,
        delivery_longitude=payload.delivery_longitude,
        building_name=payload.building_name,
        building_reference=payload.building_reference,
        compound_name=payload.compound_name,
        unit_number=payload.unit_number,
        floor=payload.floor,
        entrance=payload.entrance,
        destination_landmark=payload.destination_landmark,
        location_confirmed=payload.location_confirmed,
    )
    return _request_snapshot(vendor=vendor, products=products, payload=quote_payload, mode_config=mode_config, policy=policy)


def bind_quote(db: Session, *, customer_id: uuid.UUID, payload: OrderCreate) -> BoundQuote:
    quote = db.scalar(select(DeliveryQuote).where(DeliveryQuote.id == payload.quote_id).with_for_update())
    now = utcnow()
    if not quote or quote.customer_id != customer_id:
        raise QuoteError("Delivery quote not found")
    if quote.status == DeliveryQuoteStatus.CONSUMED:
        raise QuoteError("This delivery quote has already been used")
    expires_at = quote.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if quote.status != DeliveryQuoteStatus.ACTIVE or expires_at <= now:
        quote.status = DeliveryQuoteStatus.EXPIRED
        db.flush()
        raise QuoteError("This delivery quote has expired; refresh delivery options")
    if quote.vendor_id != payload.vendor_id:
        raise QuoteError("Quote does not belong to the selected vendor")
    snapshot = quote.request_snapshot
    quoted_items = {item["product_id"]: item for item in snapshot["items"]}
    requested_items = {str(item.product_id): item.quantity for item in payload.items}
    if requested_items != {product_id: item["quantity"] for product_id, item in quoted_items.items()}:
        raise QuoteError("The cart changed after this quote was issued")
    vendor = db.scalar(select(Vendor).where(Vendor.id == payload.vendor_id).with_for_update())
    if not vendor or not vendor.is_active:
        raise QuoteError("Vendor is not available")
    products = list(db.scalars(
        select(Product)
        .where(Product.id.in_([uuid.UUID(product_id) for product_id in quoted_items]))
        .order_by(Product.id)
        .with_for_update()
    ).all())
    if {str(product.id) for product in products} != set(quoted_items):
        raise QuoteError("A quoted product is no longer available")
    products_by_id = {str(product.id): product for product in products}
    products_with_quantities = [(products_by_id[product_id], item["quantity"]) for product_id, item in quoted_items.items()]
    current_snapshot = _snapshot_for_order_payload(
        vendor=vendor,
        products=products_with_quantities,
        payload=payload,
        mode_config=delivery_config_service.get_mode(db, quote.mode),
        policy=delivery_config_service.get_policy(db),
    )
    if _fingerprint(current_snapshot) != quote.fingerprint:
        raise QuoteError("Prices, pickup, or delivery details changed; refresh delivery options")
    quote.status = DeliveryQuoteStatus.CONSUMED
    quote.consumed_at = now
    db.flush()
    return BoundQuote(quote=quote)


def get_customer_quote(db: Session, *, customer_id: uuid.UUID, quote_id: uuid.UUID) -> DeliveryQuote:
    quote = db.get(DeliveryQuote, quote_id)
    if not quote or quote.customer_id != customer_id:
        raise QuoteError("Delivery quote not found")
    return quote


def quote_output(quote: DeliveryQuote) -> DeliveryQuoteOut:
    return DeliveryQuoteOut.model_validate(quote)
