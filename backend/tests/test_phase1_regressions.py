import asyncio
import hashlib
import hmac
import io
import math
import os
import tempfile
import threading
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta, timezone
from decimal import Decimal, ROUND_CEILING
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine, func, select, text, update
from sqlalchemy.orm import Session
from sqlalchemy.sql.dml import Update
from starlette.datastructures import UploadFile

from app.core.config import settings
from app.core.security import create_access_token
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models.base import utcnow
from app.models.delivery import (
    DeliveryModeConfig,
    DeliveryQuote,
    DispatchOffer,
    DispatchWave,
    PartnerMode,
)
from app.models.enums import (
    DeliveryMode,
    DeliveryPriority,
    DispatchOfferStatus,
    DispatchStatus,
    DispatchWaveStatus,
    OrderStatus,
    PartnerModeStatus,
    UserRole,
    VendorCategory,
)
from app.models.order import Order, OrderStatusHistory
from app.models.product import Product
from app.models.rider import RiderProfile
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.delivery import (
    DeliveryConfigUpdate,
    DeliveryModeConfigInput,
    DeliveryQuoteCreate,
    DispatchPolicyInput,
    DispatchZoneInput,
)
from app.schemas.order import OrderCreate, OrderItemIn
from app.services import (
    delivery_config_service,
    delivery_eligibility_service,
    delivery_operation_service,
    delivery_pricing_service,
    dispatch_service,
    order_service,
    rider_service,
)
from app.services.delivery_eligibility_service import PackageLoad
from test_routing import RoutingFixture


def _image_bytes(fmt: str, size: tuple[int, int] = (32, 32), color: tuple[int, int, int] = (220, 80, 40)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, color).save(buffer, format=fmt)
    return buffer.getvalue()


def _make_user(db: Session, email: str, role: UserRole, *, verified: bool = True) -> User:
    user = User(
        email=email,
        full_name=email.split("@")[0].title(),
        hashed_password="unused",
        role=role,
        is_verified=verified,
    )
    db.add(user)
    db.flush()
    return user


def _make_vendor(db: Session, owner: User) -> Vendor:
    vendor = Vendor(
        owner_id=owner.id,
        name="Phase One Shop",
        category=VendorCategory.FOOD.value,
        slug=f"phase-one-{uuid.uuid4().hex[:8]}",
        address="1 Pickup Street, Accra",
        pickup_latitude=5.6037,
        pickup_longitude=-0.1870,
        building_reference="alpha-shop-building",
        commission_rate=Decimal("0.15"),
        is_active=True,
        is_verified=True,
    )
    db.add(vendor)
    db.flush()
    return vendor


def _make_product(db: Session, vendor: Vendor) -> Product:
    product = Product(
        vendor_id=vendor.id,
        name="Regression parcel",
        slug=f"regression-parcel-{uuid.uuid4().hex[:8]}",
        price_pesewas=2500,
        stock_quantity=100,
        weight_kg=0.5,
        package_size="small",
    )
    db.add(product)
    db.flush()
    return product


def _make_rider(
    db: Session,
    email: str,
    *,
    latitude: float = 5.6037,
    longitude: float = -0.1870,
    building_reference: str | None = None,
    location_updated_at=None,
) -> tuple[User, RiderProfile]:
    user = _make_user(db, email, UserRole.RIDER)
    profile = RiderProfile(
        user_id=user.id,
        vehicle_type="Motorcycle",
        plate_number=f"GT-{uuid.uuid4().hex[:8]}",
        active_mode=DeliveryMode.MOTO,
        building_reference=building_reference,
        is_available=True,
        is_verified=True,
        latitude=latitude,
        longitude=longitude,
        location_updated_at=location_updated_at or utcnow(),
    )
    db.add(profile)
    db.flush()
    db.add(PartnerMode(
        rider_profile_id=profile.id,
        mode=DeliveryMode.MOTO,
        status=PartnerModeStatus.APPROVED,
        max_weight_kg=25,
        max_item_count=20,
        allowed_package_sizes=["small", "medium", "large"],
    ))
    db.flush()
    return user, profile


def _order_payload(db: Session, quote_id: uuid.UUID) -> OrderCreate:
    quote = db.get(DeliveryQuote, quote_id)
    snapshot = quote.request_snapshot
    return OrderCreate(
        vendor_id=quote.vendor_id,
        quote_id=quote.id,
        items=[OrderItemIn(product_id=uuid.UUID(item["product_id"]), quantity=item["quantity"]) for item in snapshot["items"]],
        delivery_address=snapshot["delivery_address"],
        delivery_notes=snapshot["delivery_notes"],
        delivery_latitude=snapshot["delivery_latitude"],
        delivery_longitude=snapshot["delivery_longitude"],
        building_name=snapshot["building_name"],
        building_reference=snapshot["building_reference"],
        compound_name=snapshot["compound_name"],
        unit_number=snapshot["unit_number"],
        floor=snapshot["floor"],
        entrance=snapshot["entrance"],
        destination_landmark=snapshot["destination_landmark"],
        location_confirmed=snapshot["location_confirmed"],
    )


def _utc(value):
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


class Phase1Fixture(RoutingFixture):
    def _rider(self, email: str, **kwargs) -> tuple[User, RiderProfile]:
        return _make_rider(self.db, email, **kwargs)

    def _configuration_payload(self) -> DeliveryConfigUpdate:
        policy = delivery_config_service.get_policy(self.db)
        policy_values = {
            name: getattr(policy, name)
            for name in DispatchPolicyInput.model_fields
        }
        modes = []
        for config in delivery_config_service.get_modes(self.db):
            values = {
                name: getattr(config, name)
                for name in DeliveryModeConfigInput.model_fields
                if name != "zones"
            }
            values["zones"] = [
                {name: getattr(zone, name) for name in DispatchZoneInput.model_fields}
                for zone in sorted(config.zones, key=lambda item: item.sort_order)
            ]
            modes.append(values)
        return DeliveryConfigUpdate.model_validate({"policy": policy_values, "modes": modes})

    def _configure(self, mutator) -> None:
        payload = self._configuration_payload()
        mutator(payload)
        delivery_config_service.update_configuration(self.db, payload)

    def _only_same_building_weight(self, payload: DeliveryConfigUpdate) -> None:
        payload.policy.ranking_weights = {
            "proximity": 0.0,
            "same_building": 1.0,
            "response_rate": 0.0,
            "acceptance_rate": 0.0,
            "location_freshness": 0.0,
        }

    def _set_moto_zones(self, zones: list[tuple[float, int, int]]) -> None:
        def mutate(payload: DeliveryConfigUpdate) -> None:
            mode = next(item for item in payload.modes if item.mode == DeliveryMode.MOTO)
            mode.zones = [
                DispatchZoneInput(
                    label=f"Test zone {index}",
                    radius_km=radius,
                    wave_size=wave_size,
                    offer_timeout_seconds=timeout,
                    sort_order=index,
                )
                for index, (radius, wave_size, timeout) in enumerate(zones)
            ]
        self._configure(mutate)

    def _quote_payload(
        self,
        *,
        vendor: Vendor | None = None,
        product: Product | None = None,
        quantity: int = 1,
        address: str = "12 Independence Avenue, Accra",
        latitude: float = 5.6137,
        longitude: float = -0.1870,
        priority: DeliveryPriority = DeliveryPriority.STANDARD,
        building_reference: str | None = None,
        delivery_notes: str | None = None,
        unit_number: str | None = None,
    ) -> DeliveryQuoteCreate:
        vendor = vendor or self.vendor_a
        product = product or self.product_a
        return DeliveryQuoteCreate(
            vendor_id=vendor.id,
            items=[OrderItemIn(product_id=product.id, quantity=quantity)],
            delivery_address=address,
            delivery_notes=delivery_notes,
            delivery_latitude=latitude,
            delivery_longitude=longitude,
            building_reference=building_reference,
            unit_number=unit_number,
            priority=priority,
        )

    def _quote_option(self, **kwargs):
        options = delivery_pricing_service.create_quote_options(
            self.db,
            customer_id=self.customer.id,
            payload=self._quote_payload(**kwargs),
        )
        option = next((item for item in options.options if item.mode == DeliveryMode.MOTO), None)
        self.assertIsNotNone(option, "Moto should be available in this fixture")
        return option

    def _ready_order(self, option=None) -> Order:
        option = option or self._quote()
        order = order_service.create_order(
            self.db,
            customer_id=self.customer.id,
            payload=_order_payload(self.db, option.quote_id),
        )
        order.status = OrderStatus.READY
        self.db.commit()
        return order

    def _offers(self, order: Order) -> list[DispatchOffer]:
        return list(self.db.scalars(
            select(DispatchOffer).where(DispatchOffer.order_id == order.id).order_by(DispatchOffer.created_at)
        ).all())

    def _waves(self, order: Order) -> list[DispatchWave]:
        return list(self.db.scalars(
            select(DispatchWave).where(DispatchWave.order_id == order.id).order_by(DispatchWave.zone_index)
        ).all())

    def _picked_up_order(self) -> Order:
        order = self._ready_order()
        dispatch_service.start_dispatch(self.db, order_id=order.id)
        offer = next(item for item in self._offers(order) if item.rider_id == self.partner.id)
        order = dispatch_service.accept_offer(self.db, rider_id=self.partner.id, offer_id=offer.id)
        order.status = OrderStatus.PICKED_UP
        self.db.commit()
        return order

    def _upload(self, order: Order, rider_id: uuid.UUID, content: bytes, filename: str = "proof.jpg") -> Order:
        upload = UploadFile(filename=filename, file=io.BytesIO(content))
        return asyncio.run(delivery_operation_service.upload_delivery_proof(
            self.db,
            rider_id=rider_id,
            order_id=order.id,
            upload=upload,
        ))


class PricingAndEligibilityTests(Phase1Fixture):
    def test_configurable_pricing_and_immutable_quote_order_money_snapshots(self) -> None:
        def configure(payload: DeliveryConfigUpdate) -> None:
            payload.policy.service_fee_pesewas = 111
            payload.policy.priority_rules["EXPRESS"]["fee_multiplier"] = 1.5
            moto = next(item for item in payload.modes if item.mode == DeliveryMode.MOTO)
            moto.base_fee_pesewas = 1234
            moto.per_km_fee_pesewas = 321
            moto.minimum_fee_pesewas = 1000
            moto.partner_share_bps = 6000

        self._configure(configure)
        option = self._quote_option(priority=DeliveryPriority.EXPRESS)
        quote = self.db.get(DeliveryQuote, option.quote_id)
        distance = rider_service.haversine_km(
            from_latitude=self.vendor_a.pickup_latitude,
            from_longitude=self.vendor_a.pickup_longitude,
            to_latitude=5.6137,
            to_longitude=-0.1870,
        )
        route_fee = 1234 + math.ceil(distance * 321)
        expected_fee = int((Decimal(route_fee) * Decimal("1.5")).quantize(Decimal("1"), rounding=ROUND_CEILING))
        self.assertEqual(quote.delivery_fee_pesewas, expected_fee)
        self.assertEqual(quote.service_fee_pesewas, 111)
        self.assertEqual(quote.partner_compensation_pesewas, expected_fee * 6000 // 10_000)
        self.assertEqual(quote.platform_delivery_margin_pesewas, expected_fee - quote.partner_compensation_pesewas)
        self.assertEqual(quote.request_snapshot["mode_config"]["base_fee_pesewas"], 1234)
        self.assertEqual(quote.request_snapshot["dispatch_policy"]["service_fee_pesewas"], 111)

        original_money = (
            quote.delivery_fee_pesewas,
            quote.service_fee_pesewas,
            quote.partner_compensation_pesewas,
            quote.platform_delivery_margin_pesewas,
            quote.total_pesewas,
        )

        def reconfigure(payload: DeliveryConfigUpdate) -> None:
            payload.policy.service_fee_pesewas = 777
            payload.policy.priority_rules["EXPRESS"]["fee_multiplier"] = 2.0
            moto = next(item for item in payload.modes if item.mode == DeliveryMode.MOTO)
            moto.base_fee_pesewas = 9000
            moto.per_km_fee_pesewas = 999
            moto.minimum_fee_pesewas = 8000
            moto.partner_share_bps = 9000

        self._configure(reconfigure)
        self.db.refresh(quote)
        self.assertEqual(original_money, (
            quote.delivery_fee_pesewas,
            quote.service_fee_pesewas,
            quote.partner_compensation_pesewas,
            quote.platform_delivery_margin_pesewas,
            quote.total_pesewas,
        ))
        self.assertEqual(quote.request_snapshot["mode_config"]["base_fee_pesewas"], 1234)
        self.assertEqual(quote.request_snapshot["dispatch_policy"]["service_fee_pesewas"], 111)

        order = order_service.create_order(
            self.db,
            customer_id=self.customer.id,
            payload=_order_payload(self.db, quote.id),
        )
        self.assertEqual(order.delivery_fee_pesewas, original_money[0])
        self.assertEqual(order.service_fee_pesewas, original_money[1])
        self.assertEqual(order.partner_compensation_pesewas, original_money[2])
        self.assertEqual(order.platform_delivery_margin_pesewas, original_money[3])
        self.assertEqual(order.total_pesewas, original_money[4])
        self.assertEqual(order.pricing_rule_version, quote.config_version)
        self.assertEqual(order.policy_version, quote.policy_version)

        new_option = self._quote_option(priority=DeliveryPriority.EXPRESS)
        new_quote = self.db.get(DeliveryQuote, new_option.quote_id)
        self.assertEqual(new_quote.service_fee_pesewas, 777)
        self.assertGreater(new_quote.delivery_fee_pesewas, quote.delivery_fee_pesewas)
        self.assertEqual(new_quote.request_snapshot["mode_config"]["base_fee_pesewas"], 9000)

    def test_mode_limit_boundaries_cover_distance_value_weight_items_and_package(self) -> None:
        config = delivery_config_service.get_mode(self.db, DeliveryMode.MOTO)
        config.max_distance_km = 2.0
        config.max_weight_kg = 5.0
        config.max_item_count = 2
        config.max_order_value_pesewas = 10_000
        config.allowed_package_sizes = ["small"]
        load = PackageLoad(item_count=2, weight_kg=5.0, package_sizes=("SMALL",), is_fragile=False)
        self.assertEqual(delivery_eligibility_service.mode_limit_reasons(
            mode_config=config,
            distance_km=2.0,
            subtotal_pesewas=10_000,
            load=load,
        ), [])
        cases = (
            (2.01, 10_000, load, "Distance exceeds"),
            (2.0, 10_001, load, "Order value exceeds"),
            (2.0, 10_000, PackageLoad(2, 5.01, ("small",), False), "Weight exceeds"),
            (2.0, 10_000, PackageLoad(3, 5.0, ("small",), False), "Item count exceeds"),
            (2.0, 10_000, PackageLoad(2, 5.0, ("extra_large",), False), "Unsupported package size"),
        )
        for distance, subtotal, package_load, expected in cases:
            with self.subTest(expected=expected):
                reasons = delivery_eligibility_service.mode_limit_reasons(
                    mode_config=config,
                    distance_km=distance,
                    subtotal_pesewas=subtotal,
                    load=package_load,
                )
                self.assertTrue(any(expected in reason for reason in reasons), reasons)

    def test_partner_capability_limits_intersect_mode_limits(self) -> None:
        capability = self.partner_mode
        config = delivery_config_service.get_mode(self.db, DeliveryMode.MOTO)
        capability.max_weight_kg = 4.0
        capability.max_item_count = 3
        capability.allowed_package_sizes = ["small"]
        config.max_weight_kg = 2.0
        config.max_item_count = 2
        self.assertEqual(delivery_eligibility_service.partner_mode_reasons(
            capability=capability,
            mode_config=config,
            load=PackageLoad(2, 2.0, ("small",), False),
        ), [])
        for load, expected in (
            (PackageLoad(2, 2.01, ("small",), False), "weight limit"),
            (PackageLoad(3, 2.0, ("small",), False), "item limit"),
            (PackageLoad(2, 2.0, ("medium",), False), "approved sizes"),
        ):
            with self.subTest(expected=expected):
                reasons = delivery_eligibility_service.partner_mode_reasons(
                    capability=capability,
                    mode_config=config,
                    load=load,
                )
                self.assertTrue(any(expected in reason for reason in reasons), reasons)

    def test_quote_options_expose_package_weight_value_and_distance_reasons(self) -> None:
        originals = (self.product_a.weight_kg, self.product_a.package_size, self.product_a.price_pesewas)
        cases = (
            ("package", {"package_size": "extra_large"}, 5.6137, "Unsupported package size"),
            ("weight", {"weight_kg": 30.0}, 5.6137, "Weight exceeds"),
            ("value", {"price_pesewas": 700_000}, 5.6137, "Order value exceeds"),
            ("distance", {}, 5.74, "Distance exceeds"),
        )
        try:
            for name, changes, latitude, expected in cases:
                with self.subTest(limit=name):
                    self.product_a.weight_kg, self.product_a.package_size, self.product_a.price_pesewas = originals
                    for field, value in changes.items():
                        setattr(self.product_a, field, value)
                    options = delivery_pricing_service.create_quote_options(
                        self.db,
                        customer_id=self.customer.id,
                        payload=self._quote_payload(latitude=latitude),
                    )
                    unavailable = next(item for item in options.unavailable if item.mode == DeliveryMode.MOTO)
                    self.assertTrue(any(expected in reason for reason in unavailable.reasons), unavailable.reasons)
        finally:
            self.product_a.weight_kg, self.product_a.package_size, self.product_a.price_pesewas = originals
            self.db.commit()


class DispatchBehaviourTests(Phase1Fixture):
    def test_pickup_proximity_and_stale_locations_control_candidates(self) -> None:
        destination_rider, _ = self._rider("destination@example.com", latitude=5.70)
        stale_rider, _ = self._rider(
            "stale@example.com",
            location_updated_at=utcnow() - timedelta(minutes=30),
        )
        option = self._quote_option(latitude=5.70)
        self.assertEqual(option.available_partner_count, 2)
        order = self._ready_order(option)
        dispatch_service.start_dispatch(self.db, order_id=order.id)
        offers = self._offers(order)
        self.assertEqual([offer.rider_id for offer in offers], [self.partner.id])
        self.assertLess(offers[0].factors["pickup_distance_km"], 0.01)
        self.assertEqual(dispatch_service.list_rider_offers(self.db, rider_id=destination_rider.id), [])
        self.assertEqual(dispatch_service.list_rider_offers(self.db, rider_id=stale_rider.id), [])

    def test_same_building_bonus_requires_normalized_structured_reference(self) -> None:
        self.vendor_a.building_reference = "alpha-shop-building"
        self.partner_profile.building_reference = None
        structured_rider, _ = self._rider(
            "structured@example.com",
            latitude=5.6087,
            building_reference="  ALPHA-SHOP-BUILDING  ",
        )
        self._rider("other-building@example.com", building_reference="other-building")
        self._configure(self._only_same_building_weight)
        order = self._ready_order()
        dispatch_service.start_dispatch(self.db, order_id=order.id)
        wave = self._waves(order)[0]
        self.assertEqual(wave.ranking_snapshot[0]["rider_id"], str(structured_rider.id))
        self.assertEqual(wave.ranking_snapshot[0]["factors"]["same_building"], 1.0)
        self.assertTrue(all(
            item["factors"]["same_building"] == 0.0
            for item in wave.ranking_snapshot
            if item["rider_id"] != str(structured_rider.id)
        ))

    def test_gps_colocation_without_structured_reference_has_no_building_bonus(self) -> None:
        self.vendor_a.building_reference = None
        self.partner_profile.building_reference = None
        self._rider("gps-twin@example.com")
        self._configure(self._only_same_building_weight)
        order = self._ready_order()
        dispatch_service.start_dispatch(self.db, order_id=order.id)
        wave = self._waves(order)[0]
        self.assertGreaterEqual(len(wave.ranking_snapshot), 2)
        self.assertTrue(all(item["factors"]["pickup_distance_km"] == 0.0 for item in wave.ranking_snapshot))
        self.assertTrue(all(item["factors"]["same_building"] == 0.0 for item in wave.ranking_snapshot))
        self.assertTrue(all("Same confirmed building" not in item["explanation"] for item in wave.ranking_snapshot))

    def test_wave_timeout_decline_expansion_and_cancellation_are_controlled(self) -> None:
        middle_rider, _ = self._rider("middle@example.com", latitude=5.6307)
        far_rider, _ = self._rider("far@example.com", latitude=5.6757)
        self._set_moto_zones([(1.0, 1, 30), (4.0, 1, 30), (10.0, 1, 30)])
        order = self._ready_order()
        dispatch_service.start_dispatch(self.db, order_id=order.id)
        dispatch_service.start_dispatch(self.db, order_id=order.id)
        self.assertEqual(len(self._waves(order)), 1)
        first_offer = self._offers(order)[0]
        self.assertEqual(first_offer.rider_id, self.partner.id)
        self.assertEqual(dispatch_service.process_due_dispatches(self.db), 0)
        self.assertEqual(len(self._waves(order)), 1)

        past = utcnow() - timedelta(seconds=1)
        first_wave = self._waves(order)[0]
        first_wave.expires_at = past
        first_offer.expires_at = past
        self.db.commit()
        self.assertEqual(dispatch_service.process_due_dispatches(self.db), 1)
        self.db.refresh(first_offer)
        self.db.refresh(first_wave)
        self.assertEqual(first_offer.status, DispatchOfferStatus.EXPIRED)
        self.assertEqual(first_wave.status, DispatchWaveStatus.COMPLETED)
        waves = self._waves(order)
        self.assertEqual([wave.zone_index for wave in waves], [0, 1])
        middle_offer = next(offer for offer in self._offers(order) if offer.rider_id == middle_rider.id)
        self.assertEqual(middle_offer.status, DispatchOfferStatus.PENDING)

        dispatch_service.decline_offer(self.db, rider_id=middle_rider.id, offer_id=middle_offer.id)
        self.db.refresh(middle_offer)
        self.assertEqual(middle_offer.status, DispatchOfferStatus.DECLINED)
        far_offer = next(offer for offer in self._offers(order) if offer.rider_id == far_rider.id)
        self.assertEqual(far_offer.status, DispatchOfferStatus.PENDING)
        self.assertEqual([wave.zone_index for wave in self._waves(order)], [0, 1, 2])

        dispatch_service.cancel_dispatch(self.db, order=order, now=past + timedelta(seconds=2))
        self.db.commit()
        self.db.refresh(order)
        self.db.refresh(far_offer)
        self.assertEqual(order.dispatch_status, DispatchStatus.CANCELLED)
        self.assertEqual(far_offer.status, DispatchOfferStatus.CANCELLED)
        self.assertEqual(self._waves(order)[-1].status, DispatchWaveStatus.CANCELLED)

    def test_expired_offer_is_rejected_and_dispatch_deadline_expires_pending_offers(self) -> None:
        order = self._ready_order()
        dispatch_service.start_dispatch(self.db, order_id=order.id)
        offer = self._offers(order)[0]
        offer.expires_at = utcnow() - timedelta(seconds=1)
        self.db.commit()
        with self.assertRaises(dispatch_service.DispatchConflict):
            dispatch_service.accept_offer(self.db, rider_id=self.partner.id, offer_id=offer.id)
        self.db.refresh(order)
        self.assertIsNone(order.rider_id)

        offer.expires_at = utcnow() + timedelta(minutes=1)
        order.dispatch_expires_at = utcnow() - timedelta(seconds=1)
        self.db.commit()
        dispatch_service.process_due_dispatches(self.db)
        self.db.refresh(offer)
        self.db.refresh(order)
        self.assertEqual(offer.status, DispatchOfferStatus.EXPIRED)
        self.assertEqual(order.dispatch_status, DispatchStatus.EXPIRED)
        with self.assertRaises(dispatch_service.DispatchConflict):
            dispatch_service.accept_offer(self.db, rider_id=self.partner.id, offer_id=offer.id)


class DeliveryPinTests(Phase1Fixture):
    def test_pin_is_hashed_snapshot_ttl_authorized_and_expirable(self) -> None:
        ready_order = self._ready_order()
        with self.assertRaises(delivery_operation_service.DeliveryOperationError):
            delivery_operation_service.generate_delivery_pin(self.db, customer_id=self.customer.id, order_id=ready_order.id)
        dispatch_service.start_dispatch(self.db, order_id=ready_order.id)
        offer = self._offers(ready_order)[0]
        order = dispatch_service.accept_offer(self.db, rider_id=self.partner.id, offer_id=offer.id)
        other_customer = self._user("pin-other@example.com", UserRole.CUSTOMER)
        self.db.commit()
        with self.assertRaises(delivery_operation_service.DeliveryOperationError):
            delivery_operation_service.generate_delivery_pin(self.db, customer_id=other_customer.id, order_id=order.id)

        policy = delivery_config_service.get_policy(self.db)
        policy.delivery_pin_ttl_seconds = 600
        self.db.commit()
        with patch.object(delivery_operation_service.secrets, "randbelow", return_value=123456):
            output = delivery_operation_service.generate_delivery_pin(self.db, customer_id=self.customer.id, order_id=order.id)
        self.db.refresh(order)
        self.assertEqual(output.delivery_pin, "123456")
        expected_hash = hmac.new(settings.JWT_SECRET.encode(), b"123456", hashlib.sha256).hexdigest()
        self.assertEqual(order.delivery_pin_hash, expected_hash)
        self.assertNotEqual(order.delivery_pin_hash, output.delivery_pin)
        self.assertIsNone(order.delivery_pin)
        self.assertEqual(order.delivery_pin_attempts, 0)
        self.assertEqual((output.expires_at - _utc(order.delivery_pin_generated_at)).total_seconds(), 3600)

        other_rider, _ = self._rider("pin-other-rider@example.com")
        self.db.commit()
        with self.assertRaises(delivery_operation_service.DeliveryOperationError):
            delivery_operation_service.verify_delivery_pin(self.db, rider_id=other_rider.id, order_id=order.id, pin=output.delivery_pin)
        with self.assertRaises(delivery_operation_service.DeliveryOperationError):
            delivery_operation_service.verify_delivery_pin(self.db, rider_id=self.partner.id, order_id=order.id, pin=output.delivery_pin)
        order.status = OrderStatus.PICKED_UP
        order.delivery_proof_key = "tests/proof.jpg"
        order.delivery_pin_expires_at = utcnow() - timedelta(seconds=1)
        self.db.commit()
        with self.assertRaisesRegex(delivery_operation_service.DeliveryOperationError, "current delivery PIN"):
            delivery_operation_service.verify_delivery_pin(self.db, rider_id=self.partner.id, order_id=order.id, pin=output.delivery_pin)
        self.db.refresh(order)
        self.assertEqual(order.status, OrderStatus.PICKED_UP)
        self.assertEqual(order.delivery_pin_attempts, 0)

    def test_pin_five_attempt_lock_rotation_and_success_clear_secret(self) -> None:
        order = self._picked_up_order()
        order.delivery_proof_key = "tests/proof.jpg"
        self.db.commit()
        with patch.object(delivery_operation_service.secrets, "randbelow", side_effect=[111111, 222222]):
            first = delivery_operation_service.generate_delivery_pin(self.db, customer_id=self.customer.id, order_id=order.id)
            first_hash = order.delivery_pin_hash
            for attempt in range(1, 6):
                with self.assertRaisesRegex(delivery_operation_service.DeliveryOperationError, "Incorrect"):
                    delivery_operation_service.verify_delivery_pin(self.db, rider_id=self.partner.id, order_id=order.id, pin="000000")
                self.db.refresh(order)
                self.assertEqual(order.delivery_pin_attempts, attempt)
            with self.assertRaisesRegex(delivery_operation_service.DeliveryOperationError, "Too many"):
                delivery_operation_service.verify_delivery_pin(self.db, rider_id=self.partner.id, order_id=order.id, pin=first.delivery_pin)
            self.db.refresh(order)
            self.assertEqual(order.delivery_pin_attempts, 5)
            self.assertEqual(order.status, OrderStatus.PICKED_UP)

            rotated = delivery_operation_service.generate_delivery_pin(self.db, customer_id=self.customer.id, order_id=order.id)
            self.db.refresh(order)
            self.assertNotEqual(order.delivery_pin_hash, first_hash)
            self.assertEqual(order.delivery_pin_attempts, 0)
            with self.assertRaisesRegex(delivery_operation_service.DeliveryOperationError, "Incorrect"):
                delivery_operation_service.verify_delivery_pin(self.db, rider_id=self.partner.id, order_id=order.id, pin=first.delivery_pin)
            delivered = delivery_operation_service.verify_delivery_pin(
                self.db,
                rider_id=self.partner.id,
                order_id=order.id,
                pin=rotated.delivery_pin,
            )
        self.assertEqual(delivered.status, OrderStatus.DELIVERED)
        self.assertIsNotNone(delivered.delivered_at)
        self.assertIsNone(delivered.delivery_pin_hash)
        self.assertIsNone(delivered.delivery_pin_expires_at)
        history = self.db.scalar(select(OrderStatusHistory).where(
            OrderStatusHistory.order_id == order.id,
            OrderStatusHistory.status == OrderStatus.DELIVERED,
        ))
        self.assertIsNotNone(history)
        self.assertEqual(history.actor_id, self.partner.id)


class DeliveryProofTests(Phase1Fixture):
    def test_proof_authorization_type_size_private_storage_and_replacement(self) -> None:
        order = self._ready_order()
        dispatch_service.start_dispatch(self.db, order_id=order.id)
        offer = self._offers(order)[0]
        order = dispatch_service.accept_offer(self.db, rider_id=self.partner.id, offer_id=offer.id)
        other_rider, _ = self._rider("proof-other@example.com")
        self.db.commit()
        png = _image_bytes("PNG")
        with tempfile.TemporaryDirectory() as temporary_directory:
            root = Path(temporary_directory).resolve()
            with patch.object(settings, "DELIVERY_PROOF_DIR", str(root)), patch.object(settings, "DELIVERY_PROOF_MAX_BYTES", 4096):
                with self.assertRaises(delivery_operation_service.DeliveryOperationError):
                    self._upload(order, other_rider.id, png)
                order.status = OrderStatus.READY
                self.db.commit()
                with self.assertRaises(delivery_operation_service.DeliveryOperationError):
                    self._upload(order, self.partner.id, png)
                order.status = OrderStatus.RIDER_ASSIGNED
                self.db.commit()
                for invalid in (
                    b"",
                    b"not-an-image",
                    b"\x89PNG\r\n\x1a\n" + b"payload",
                    b"<html><script>alert(1)</script></html>",
                    png + b"x" * 5000,
                ):
                    with self.subTest(size=len(invalid)):
                        with self.assertRaises(delivery_operation_service.DeliveryOperationError):
                            self._upload(order, self.partner.id, invalid)
                self.assertIsNone(order.delivery_proof_key)
                self.assertEqual(list(root.rglob("*")), [])

                previous_path = None
                for fmt, extension in (("JPEG", "jpg"), ("PNG", "png"), ("WEBP", "webp")):
                    content = _image_bytes(fmt)
                    order = self._upload(order, self.partner.id, content, filename="../../customer-name.jpg")
                    path = delivery_operation_service.proof_path(order.delivery_proof_key)
                    self.assertTrue(path.is_relative_to(root))
                    self.assertTrue(path.parent.is_relative_to(root / str(order.id)))
                    self.assertEqual(path.suffix, f".{extension}")
                    stored = path.read_bytes()
                    with Image.open(io.BytesIO(stored)) as decoded:
                        self.assertEqual(decoded.format, fmt)
                        self.assertEqual(decoded.size, (32, 32))
                    self.assertLessEqual(len(stored), 4096)
                    self.assertNotIn("customer-name", order.delivery_proof_key)
                    self.assertEqual(order.delivery_proof_uploaded_by_id, self.partner.id)
                    self.assertIsNotNone(order.delivery_proof_uploaded_at)
                    if previous_path is not None:
                        self.assertFalse(previous_path.exists())
                    previous_path = path
                self.assertEqual(len([path for path in root.rglob("*") if path.is_file()]), 1)

                with patch.object(self.db, "commit", side_effect=RuntimeError("forced commit failure")):
                    with self.assertRaisesRegex(RuntimeError, "forced commit failure"):
                        self._upload(order, self.partner.id, _image_bytes("JPEG", color=(10, 10, 10)))
                self.db.rollback()
                self.db.refresh(order)
                self.assertEqual(order.delivery_proof_key, previous_path.relative_to(root).as_posix())
                self.assertTrue(previous_path.exists())
                self.assertEqual(len([path for path in root.rglob("*") if path.is_file()]), 1)
                with self.assertRaises(delivery_operation_service.DeliveryOperationError):
                    delivery_operation_service.proof_path("../outside.jpg")
                with self.assertRaises(delivery_operation_service.DeliveryOperationError):
                    delivery_operation_service.proof_path(str(root.parent / "outside-absolute.jpg"))


class Phase1ApiFixture(Phase1Fixture):
    def setUp(self) -> None:
        super().setUp()
        app.dependency_overrides[get_db] = self._override_db
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.client.close()
        app.dependency_overrides.pop(get_db, None)
        super().tearDown()

    def _override_db(self):
        db = Session(self.engine, expire_on_commit=False)
        try:
            yield db
        finally:
            db.close()

    def _headers(self, user: User) -> dict[str, str]:
        token = create_access_token(str(user.id), user.role.value)
        return {"Authorization": f"Bearer {token}"}


class OfferPrivacyAndProofApiTests(Phase1ApiFixture):
    def test_targeted_offer_privacy_role_scoping_and_post_assignment_details(self) -> None:
        other_rider, _ = self._rider("offer-other@example.com")
        admin = self._user("offer-admin@example.com", UserRole.ADMIN)
        self.customer.phone = "+233200000001"
        self.db.commit()
        option = self._quote_option(
            address="Private delivery address 42",
            delivery_notes="Private gate instructions",
            unit_number="PRIVATE-UNIT-9",
        )
        order = self._ready_order(option)
        dispatch_service.start_dispatch(self.db, order_id=order.id)
        offer_by_rider = {offer.rider_id: offer for offer in self._offers(order)}
        self.assertEqual(set(offer_by_rider), {self.partner.id, other_rider.id})

        response = self.client.get("/api/v1/rider/offers", headers=self._headers(self.partner))
        self.assertEqual(response.status_code, 200, response.text)
        offer_payload = response.json()[0]
        forbidden = {
            "delivery_address", "delivery_notes", "customer_phone", "pickup_address",
            "building_reference", "unit_number", "floor", "entrance",
            "delivery_latitude", "delivery_longitude",
        }
        self.assertTrue(forbidden.isdisjoint(offer_payload))
        for private_value in ("Private delivery address 42", "Private gate instructions", "PRIVATE-UNIT-9", "+233200000001"):
            self.assertNotIn(private_value, response.text)
        self.assertEqual(self.client.get("/api/v1/rider/offers", headers=self._headers(other_rider)).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/rider/offers").status_code, 401)
        for user in (self.customer, self.owner_a, admin):
            self.assertEqual(self.client.get("/api/v1/rider/offers", headers=self._headers(user)).status_code, 403)
        foreign_offer_id = offer_by_rider[other_rider.id].id
        self.assertEqual(self.client.post(f"/api/v1/rider/offers/{foreign_offer_id}/accept", headers=self._headers(self.partner)).status_code, 404)
        self.assertEqual(self.client.post(f"/api/v1/rider/offers/{foreign_offer_id}/decline", headers=self._headers(self.partner)).status_code, 404)

        own_offer_id = offer_by_rider[self.partner.id].id
        accepted = self.client.post(f"/api/v1/rider/offers/{own_offer_id}/accept", headers=self._headers(self.partner))
        self.assertEqual(accepted.status_code, 200, accepted.text)
        job = accepted.json()
        self.assertEqual(job["delivery_address"], "Private delivery address 42")
        self.assertEqual(job["delivery_notes"], "Private gate instructions")
        self.assertIsNone(job["unit_number"])
        self.assertIsNone(job["customer_phone"])
        self.assertIsNone(job["delivery_latitude"])
        self.assertEqual(self.client.get("/api/v1/rider/jobs", headers=self._headers(other_rider)).json(), [])
        self.assertEqual(self.client.get(f"/api/v1/orders/{order.id}", headers=self._headers(other_rider)).status_code, 403)
        self.assertEqual(self.client.get(f"/api/v1/orders/{order.id}", headers=self._headers(self.partner)).status_code, 200)

    def test_proof_download_is_authenticated_and_scoped_to_order_participants(self) -> None:
        order = self._picked_up_order()
        other_customer = self._user("proof-customer@example.com", UserRole.CUSTOMER)
        other_rider, _ = self._rider("proof-rider@example.com")
        admin = self._user("proof-admin@example.com", UserRole.ADMIN)
        self.db.commit()
        content = _image_bytes("PNG")
        with tempfile.TemporaryDirectory() as temporary_directory:
            with patch.object(settings, "DELIVERY_PROOF_DIR", temporary_directory):
                self._upload(order, self.partner.id, content, filename="proof.png")
                url = f"/api/v1/delivery/orders/{order.id}/proof"
                for user in (self.customer, self.partner, admin):
                    response = self.client.get(url, headers=self._headers(user))
                    self.assertEqual(response.status_code, 200, response.text)
                    with Image.open(io.BytesIO(response.content)) as decoded:
                        self.assertEqual(decoded.format, "PNG")
                    self.assertEqual(response.headers["content-type"], "image/png")
                for user in (other_customer, other_rider, self.owner_a):
                    self.assertEqual(self.client.get(url, headers=self._headers(user)).status_code, 404)
                self.assertEqual(self.client.get(url).status_code, 401)
                self.assertEqual(self.client.post(
                    f"/api/v1/rider/jobs/{order.id}/proof",
                    headers=self._headers(self.customer),
                    files={"upload": ("proof.png", io.BytesIO(content), "image/png")},
                ).status_code, 403)


class LiveTrackingApiTests(Phase1ApiFixture):
    def test_tracking_is_scoped_to_order_participants_and_hides_location_when_inactive(self) -> None:
        order = self._picked_up_order()
        other_customer = self._user("tracking-customer@example.com", UserRole.CUSTOMER)
        other_rider, _ = self._rider("tracking-rider@example.com")
        admin = self._user("tracking-admin@example.com", UserRole.ADMIN)
        self.db.commit()
        url = f"/api/v1/delivery/orders/{order.id}/tracking"

        self.assertEqual(self.client.get(url).status_code, 401)
        for user in (self.customer, self.partner, self.owner_a, admin):
            response = self.client.get(url, headers=self._headers(user))
            self.assertEqual(response.status_code, 200, response.text)
            payload = response.json()
            self.assertEqual(payload["order_id"], str(order.id))
            self.assertTrue(payload["active_delivery"])
            self.assertEqual(payload["partner_name"], self.partner.full_name)
            self.assertEqual(payload["partner_latitude"], self.partner_profile.latitude)
            self.assertEqual(payload["partner_longitude"], self.partner_profile.longitude)
            self.assertTrue(payload["partner_location_fresh"])
            self.assertIsNotNone(payload["partner_location_updated_at"])
            self.assertEqual(payload["next_stop"], "delivery")
            self.assertEqual(payload["pickup_latitude"], self.vendor_a.pickup_latitude)
            self.assertEqual(payload["delivery_latitude"], 5.6137)
        for user in (other_customer, other_rider, self.owner_b):
            response = self.client.get(url, headers=self._headers(user))
            self.assertEqual(response.status_code, 404)
            self.assertNotIn("partner_latitude", response.text)

        # Once an order is no longer active, partner identity and position disappear.
        order = self.db.get(Order, order.id)
        order.status = OrderStatus.DELIVERED
        order.delivered_at = utcnow()
        self.db.commit()
        response = self.client.get(url, headers=self._headers(self.customer))
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertFalse(payload["active_delivery"])
        self.assertEqual(payload["stage"], "delivered")
        self.assertIsNone(payload["partner_name"])
        self.assertIsNone(payload["partner_latitude"])
        self.assertIsNone(payload["partner_longitude"])
        self.assertIsNone(payload["partner_location_updated_at"])
        self.assertFalse(payload["partner_location_fresh"])
        self.assertEqual(payload["eta_minutes"], 0)
        self.assertEqual(
            self.client.get(url, headers=self._headers(other_rider)).status_code,
            404,
        )

    def test_tracking_stage_eta_and_last_known_location_for_active_delivery(self) -> None:
        order = self._ready_order()
        dispatch_service.start_dispatch(self.db, order_id=order.id)
        offer = next(item for item in self._offers(order) if item.rider_id == self.partner.id)
        order = dispatch_service.accept_offer(self.db, rider_id=self.partner.id, offer_id=offer.id)
        self.assertEqual(order.status, OrderStatus.RIDER_ASSIGNED)
        url = f"/api/v1/delivery/orders/{order.id}/tracking"
        headers = self._headers(self.customer)
        pickup_to_delivery = rider_service.haversine_km(
            from_latitude=self.vendor_a.pickup_latitude,
            from_longitude=self.vendor_a.pickup_longitude,
            to_latitude=5.6137,
            to_longitude=-0.1870,
        )

        # Assigned partner is placed at the vendor pickup point: heading to pickup, ETA live.
        response = self.client.get(url, headers=headers)
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["stage"], "rider_assigned")
        self.assertTrue(payload["active_delivery"])
        self.assertEqual(payload["next_stop"], "pickup")
        self.assertTrue(payload["partner_location_fresh"])
        self.assertTrue(payload["eta_live"])
        self.assertIsNotNone(payload["eta_minutes"])
        self.assertAlmostEqual(
            payload["distance_remaining_km"],
            round(pickup_to_delivery, 2),
            places=2,
        )

        picked_up = self.client.patch(
            f"/api/v1/rider/jobs/{order.id}/status",
            headers=self._headers(self.partner),
            json={"status": "picked_up"},
        )
        self.assertEqual(picked_up.status_code, 200, picked_up.text)

        response = self.client.get(url, headers=headers)
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["status"], "picked_up")
        self.assertEqual(payload["stage"], "on_the_way")
        self.assertEqual(payload["next_stop"], "delivery")
        self.assertTrue(payload["eta_live"])
        self.assertGreaterEqual(payload["eta_minutes"], 1)
        self.assertAlmostEqual(
            payload["distance_remaining_km"],
            round(pickup_to_delivery, 2),
            places=2,
        )

        # Signal lost: keep showing the last known position, mark it stale, and
        # stop advertising a live ETA or the arriving stage.
        self.partner_profile.latitude = 5.6137
        self.partner_profile.longitude = -0.1870
        self.partner_profile.location_updated_at = utcnow() - timedelta(seconds=600)
        self.db.commit()
        response = self.client.get(url, headers=headers)
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["stage"], "on_the_way")
        self.assertTrue(payload["active_delivery"])
        self.assertFalse(payload["partner_location_fresh"])
        self.assertGreaterEqual(payload["partner_location_age_seconds"], 599)
        self.assertEqual(payload["location_max_age_seconds"], 300)
        self.assertEqual(payload["partner_latitude"], 5.6137)
        self.assertEqual(payload["partner_longitude"], -0.1870)
        self.assertIsNotNone(payload["partner_location_updated_at"])
        self.assertFalse(payload["eta_live"])
        self.assertEqual(payload["eta_minutes"], order.estimated_delivery_minutes)
        self.assertEqual(payload["distance_remaining_km"], 0.0)

        # Fresh position at the drop-off flips the derived stage to arriving.
        self.partner_profile.location_updated_at = utcnow()
        self.db.commit()
        response = self.client.get(url, headers=headers)
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["stage"], "arriving")
        self.assertTrue(payload["partner_location_fresh"])
        self.assertTrue(payload["eta_live"])
        self.assertEqual(payload["eta_minutes"], 1)
        self.assertEqual(payload["distance_remaining_km"], 0.0)

        # No GPS fix at all: partner is still named, but ETA falls back to the estimate.
        self.partner_profile.latitude = None
        self.partner_profile.longitude = None
        self.partner_profile.location_updated_at = None
        self.db.commit()
        response = self.client.get(url, headers=headers)
        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["stage"], "on_the_way")
        self.assertEqual(payload["partner_name"], self.partner.full_name)
        self.assertIsNone(payload["partner_latitude"])
        self.assertIsNone(payload["partner_longitude"])
        self.assertFalse(payload["partner_location_fresh"])
        self.assertFalse(payload["eta_live"])
        self.assertEqual(payload["eta_minutes"], order.estimated_delivery_minutes)
        self.assertAlmostEqual(
            payload["distance_remaining_km"],
            round(pickup_to_delivery, 2),
            places=2,
        )


class AtomicDispatchAcceptanceTests(unittest.TestCase):
    def _prepare_order(self, engine) -> tuple[uuid.UUID, uuid.UUID, uuid.UUID, dict[uuid.UUID, uuid.UUID]]:
        with Session(engine, expire_on_commit=False) as setup:
            customer = _make_user(setup, "race-customer@example.com", UserRole.CUSTOMER)
            owner = _make_user(setup, "race-owner@example.com", UserRole.VENDOR)
            vendor = _make_vendor(setup, owner)
            product = _make_product(setup, vendor)
            first_rider, _ = _make_rider(setup, "race-first@example.com")
            second_rider, _ = _make_rider(setup, "race-second@example.com")
            delivery_config_service.ensure_delivery_configuration(setup)
            options = delivery_pricing_service.create_quote_options(
                setup,
                customer_id=customer.id,
                payload=DeliveryQuoteCreate(
                    vendor_id=vendor.id,
                    items=[OrderItemIn(product_id=product.id, quantity=1)],
                    delivery_address="12 Independence Avenue, Accra",
                    delivery_latitude=5.6137,
                    delivery_longitude=-0.1870,
                ),
            )
            option = next(item for item in options.options if item.mode == DeliveryMode.MOTO)
            order = order_service.create_order(
                setup,
                customer_id=customer.id,
                payload=_order_payload(setup, option.quote_id),
            )
            order.status = OrderStatus.READY
            setup.commit()
            dispatch_service.start_dispatch(setup, order_id=order.id)
            offers = list(setup.scalars(select(DispatchOffer).where(DispatchOffer.order_id == order.id)).all())
            self.assertEqual(len(offers), 2)
            return order.id, first_rider.id, second_rider.id, {offer.rider_id: offer.id for offer in offers}

    def _assert_single_assignment(
        self,
        engine,
        order_id: uuid.UUID,
        first_rider_id: uuid.UUID,
        second_rider_id: uuid.UUID,
        results: list[tuple[str, object]],
    ) -> None:
        self.assertEqual(sorted(result[0] for result in results), ["accepted", "conflict"], results)
        winner_id = next(result[1] for result in results if result[0] == "accepted")
        self.assertIn(winner_id, {first_rider_id, second_rider_id})

        with Session(engine, expire_on_commit=False) as verification:
            order = verification.get(Order, order_id)
            self.assertEqual(order.rider_id, winner_id)
            self.assertEqual(order.status, OrderStatus.RIDER_ASSIGNED)
            self.assertEqual(order.dispatch_status, DispatchStatus.ASSIGNED)
            offers = list(verification.scalars(select(DispatchOffer).where(DispatchOffer.order_id == order_id)).all())
            self.assertEqual(sum(offer.status == DispatchOfferStatus.ACCEPTED for offer in offers), 1)
            self.assertEqual(sum(offer.status == DispatchOfferStatus.WITHDRAWN for offer in offers), 1)
            self.assertEqual(verification.scalar(select(func.count(Order.id)).select_from(Order).where(
                Order.id == order_id,
                Order.status.in_((OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP)),
            )), 1)
            self.assertEqual(verification.scalar(select(func.count(OrderStatusHistory.id)).select_from(OrderStatusHistory).where(
                OrderStatusHistory.order_id == order_id,
                OrderStatusHistory.status == OrderStatus.RIDER_ASSIGNED,
            )), 1)
            loser_id = second_rider_id if winner_id == first_rider_id else first_rider_id
            loser_offer = next(offer for offer in offers if offer.rider_id == loser_id)
            with self.assertRaises(dispatch_service.DispatchConflict):
                dispatch_service.accept_offer(verification, rider_id=loser_id, offer_id=loser_offer.id)

    def test_sqlite_two_session_race_assigns_exactly_one_rider(self) -> None:
        with tempfile.TemporaryDirectory() as temporary_directory:
            engine = create_engine(
                f"sqlite:///{Path(temporary_directory) / 'race.db'}",
                connect_args={"check_same_thread": False, "timeout": 10},
            )
            try:
                Base.metadata.create_all(engine)
                order_id, first_rider_id, second_rider_id, offer_by_rider = self._prepare_order(engine)
                barrier = threading.Barrier(2)

                class RacingSession(Session):
                    def execute(self, statement, *args, **kwargs):
                        if isinstance(statement, Update) and statement.table.name == "orders":
                            barrier.wait(timeout=10)
                        return super().execute(statement, *args, **kwargs)

                def accept(rider_id: uuid.UUID):
                    with RacingSession(engine, expire_on_commit=False) as db:
                        try:
                            accepted = dispatch_service.accept_offer(
                                db,
                                rider_id=rider_id,
                                offer_id=offer_by_rider[rider_id],
                            )
                            return "accepted", accepted.rider_id
                        except dispatch_service.DispatchConflict as exc:
                            return "conflict", str(exc)
                        except Exception as exc:
                            return "error", repr(exc)

                with ThreadPoolExecutor(max_workers=2) as executor:
                    results = list(executor.map(accept, (first_rider_id, second_rider_id)))
                self._assert_single_assignment(engine, order_id, first_rider_id, second_rider_id, results)
            finally:
                engine.dispose()

    @unittest.skipUnless(os.environ.get("ROADMAN_TEST_POSTGRES_URL"), "Set ROADMAN_TEST_POSTGRES_URL to run the PostgreSQL race test")
    def test_postgresql_two_session_race_assigns_exactly_one_rider(self) -> None:
        database_url = os.environ["ROADMAN_TEST_POSTGRES_URL"]
        if not database_url.startswith(("postgresql://", "postgresql+psycopg://")):
            self.skipTest("ROADMAN_TEST_POSTGRES_URL must use PostgreSQL")
        schema = f"roadman_test_{uuid.uuid4().hex}"
        admin_engine = create_engine(database_url, pool_pre_ping=True)
        try:
            with admin_engine.begin() as connection:
                connection.execute(text(f'CREATE SCHEMA "{schema}"'))
            try:
                engine = create_engine(
                    database_url,
                    pool_pre_ping=True,
                    execution_options={"schema_translate_map": {None: schema}},
                )
                try:
                    Base.metadata.create_all(engine)
                    order_id, first_rider_id, second_rider_id, offer_by_rider = self._prepare_order(engine)
                    barrier = threading.Barrier(2)

                    def accept(rider_id: uuid.UUID):
                        barrier.wait(timeout=10)
                        with Session(engine, expire_on_commit=False) as db:
                            try:
                                accepted = dispatch_service.accept_offer(
                                    db,
                                    rider_id=rider_id,
                                    offer_id=offer_by_rider[rider_id],
                                )
                                return "accepted", accepted.rider_id
                            except dispatch_service.DispatchConflict as exc:
                                return "conflict", str(exc)
                            except Exception as exc:
                                return "error", repr(exc)

                    with ThreadPoolExecutor(max_workers=2) as executor:
                        results = list(executor.map(accept, (first_rider_id, second_rider_id)))
                    self._assert_single_assignment(engine, order_id, first_rider_id, second_rider_id, results)
                finally:
                    engine.dispose()
            finally:
                with admin_engine.begin() as connection:
                    connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        finally:
            admin_engine.dispose()


if __name__ == "__main__":
    unittest.main()
