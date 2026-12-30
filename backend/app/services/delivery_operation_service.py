from __future__ import annotations

import hashlib
import hmac
import math
import secrets
import uuid
from datetime import timedelta, timezone
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.base import utcnow
from app.models.delivery import DeliveryModeConfig, DeliveryQuote
from app.models.enums import DeliveryMode, OrderStatus, UserRole
from app.models.order import Order, OrderStatusHistory
from app.models.rider import RiderProfile
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.delivery import DeliveryPinOut, DeliveryTrackingOut
from app.services import delivery_eligibility_service, file_security, ledger_service, rider_service


class DeliveryOperationError(ValueError):
    pass


ACTIVE_DELIVERY_STATUSES = (OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP)
ARRIVING_DISTANCE_KM = 0.35
FALLBACK_SPEEDS_KMH = {
    DeliveryMode.WALK: 4.5,
    DeliveryMode.CYCLE: 14.0,
    DeliveryMode.MOTO: 22.0,
    DeliveryMode.DRIVE: 28.0,
}


def _policy_for_order(db: Session, order: Order) -> dict:
    if order.quote_id:
        quote = db.get(DeliveryQuote, order.quote_id)
        if quote:
            return quote.request_snapshot["dispatch_policy"]
    from app.services import delivery_config_service
    policy = delivery_config_service.get_policy(db)
    return {
        "location_max_age_seconds": policy.location_max_age_seconds,
        "delivery_pin_ttl_seconds": policy.delivery_pin_ttl_seconds,
    }


def _pin_digest(pin: str) -> str:
    return hmac.new(settings.JWT_SECRET.encode(), pin.encode(), hashlib.sha256).hexdigest()


def _can_view_tracking(db: Session, order: Order, user: User) -> bool:
    if order.customer_id == user.id:
        return True
    if user.role == UserRole.ADMIN:
        return True
    if user.role == UserRole.RIDER and order.rider_id == user.id:
        return True
    if user.role == UserRole.VENDOR:
        vendor = db.get(Vendor, order.vendor_id)
        return bool(vendor and vendor.owner_id == user.id)
    return False


def _distance_km(
    origin: tuple[float | None, float | None],
    destination: tuple[float | None, float | None],
) -> float | None:
    origin_latitude, origin_longitude = origin
    destination_latitude, destination_longitude = destination
    if None in (origin_latitude, origin_longitude, destination_latitude, destination_longitude):
        return None
    return rider_service.haversine_km(
        from_latitude=origin_latitude,
        from_longitude=origin_longitude,
        to_latitude=destination_latitude,
        to_longitude=destination_longitude,
    )


def _mode_speed_kmh(db: Session, mode: DeliveryMode | None) -> float | None:
    if mode is None:
        return None
    config = db.scalar(select(DeliveryModeConfig).where(DeliveryModeConfig.mode == mode))
    if config and config.average_speed_kmh:
        return float(config.average_speed_kmh)
    return FALLBACK_SPEEDS_KMH.get(mode)


def _tracking_stage(status: OrderStatus, *, arriving: bool) -> str:
    if status in (OrderStatus.PLACED, OrderStatus.PAID):
        return "placed"
    if status == OrderStatus.ACCEPTED:
        return "confirmed"
    if status == OrderStatus.PREPARING:
        return "preparing"
    if status == OrderStatus.READY:
        return "ready"
    if status == OrderStatus.RIDER_ASSIGNED:
        return "rider_assigned"
    if status == OrderStatus.PICKED_UP:
        return "arriving" if arriving else "on_the_way"
    if status in (OrderStatus.DELIVERED, OrderStatus.COMPLETED):
        return "delivered"
    if status == OrderStatus.CANCELLED:
        return "cancelled"
    return status.value


def get_tracking(db: Session, *, user: User, order_id: uuid.UUID) -> DeliveryTrackingOut:
    order = db.get(Order, order_id)
    if not order or not _can_view_tracking(db, order, user):
        raise DeliveryOperationError("Order not found")

    policy = _policy_for_order(db, order)
    location_max_age_seconds = int(policy["location_max_age_seconds"])
    active_delivery = order.rider_id is not None and order.status in ACTIVE_DELIVERY_STATUSES

    partner_name = None
    partner_mode = None
    partner_latitude = None
    partner_longitude = None
    partner_location_updated_at = None
    partner_location_age_seconds = None
    partner_location_fresh = False

    if active_delivery and order.rider_id:
        partner = db.get(User, order.rider_id)
        profile = db.scalar(select(RiderProfile).where(RiderProfile.user_id == order.rider_id))
        partner_name = partner.full_name if partner else None
        partner_mode = profile.active_mode if profile else None
        # Last-known position stays available while the delivery is active, even
        # when stale, so viewers can see where the partner was last located.
        if profile and profile.latitude is not None and profile.longitude is not None:
            partner_latitude = profile.latitude
            partner_longitude = profile.longitude
            partner_location_updated_at = profile.location_updated_at
            age = delivery_eligibility_service.location_age_seconds(profile)
            if age is not None:
                partner_location_age_seconds = int(round(age))
                partner_location_fresh = age <= location_max_age_seconds

    pickup = (order.pickup_latitude, order.pickup_longitude)
    destination = (order.delivery_latitude, order.delivery_longitude)
    partner_position = (partner_latitude, partner_longitude)
    pickup_to_delivery = _distance_km(pickup, destination)
    distance_to_delivery = _distance_km(partner_position, destination) if active_delivery else None
    distance_to_pickup = _distance_km(partner_position, pickup) if active_delivery else None

    distance_remaining_km: float | None
    next_stop: str | None
    if order.status == OrderStatus.PICKED_UP:
        next_stop = "delivery"
        distance_remaining_km = distance_to_delivery if distance_to_delivery is not None else pickup_to_delivery
    elif order.status == OrderStatus.RIDER_ASSIGNED:
        next_stop = "pickup"
        if distance_to_pickup is not None:
            distance_remaining_km = distance_to_pickup + (pickup_to_delivery or 0.0)
        elif distance_to_delivery is not None:
            distance_remaining_km = distance_to_delivery
        else:
            distance_remaining_km = pickup_to_delivery
    else:
        next_stop = None
        distance_remaining_km = pickup_to_delivery

    arriving = bool(
        order.status == OrderStatus.PICKED_UP
        and partner_location_fresh
        and distance_to_delivery is not None
        and distance_to_delivery <= ARRIVING_DISTANCE_KM
    )

    eta_live = bool(
        active_delivery
        and partner_location_fresh
        and partner_latitude is not None
        and distance_remaining_km is not None
    )
    eta_minutes: int | None
    if order.status in (OrderStatus.DELIVERED, OrderStatus.COMPLETED):
        eta_minutes = 0
    elif eta_live:
        speed_kmh = _mode_speed_kmh(db, order.delivery_mode) or 20.0
        eta_minutes = max(1, int(math.ceil(distance_remaining_km / speed_kmh * 60)))
    else:
        eta_minutes = order.estimated_delivery_minutes

    return DeliveryTrackingOut(
        order_id=order.id,
        status=order.status.value,
        stage=_tracking_stage(order.status, arriving=arriving),
        active_delivery=active_delivery,
        delivery_mode=order.delivery_mode,
        delivery_priority=order.delivery_priority,
        dispatch_status=order.dispatch_status,
        estimated_delivery_minutes=order.estimated_delivery_minutes,
        eta_minutes=eta_minutes,
        eta_live=eta_live,
        distance_remaining_km=(
            round(distance_remaining_km, 2) if distance_remaining_km is not None else None
        ),
        next_stop=next_stop,
        partner_name=partner_name,
        partner_mode=partner_mode,
        partner_latitude=partner_latitude,
        partner_longitude=partner_longitude,
        partner_location_updated_at=partner_location_updated_at,
        partner_location_age_seconds=partner_location_age_seconds,
        partner_location_fresh=partner_location_fresh,
        location_max_age_seconds=location_max_age_seconds,
        pickup_latitude=order.pickup_latitude,
        pickup_longitude=order.pickup_longitude,
        delivery_latitude=order.delivery_latitude,
        delivery_longitude=order.delivery_longitude,
        delivered_at=order.delivered_at,
    )


def generate_delivery_pin(db: Session, *, customer_id: uuid.UUID, order_id: uuid.UUID) -> DeliveryPinOut:
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if not order or order.customer_id != customer_id:
        raise DeliveryOperationError("Order not found")
    if not order.rider_id or order.status not in (OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP):
        raise DeliveryOperationError("A delivery PIN is available only after a partner is assigned")
    pin = f"{secrets.randbelow(1_000_000):06d}"
    now = utcnow()
    expires_at = now + timedelta(seconds=_policy_for_order(db, order)["delivery_pin_ttl_seconds"])
    order.delivery_pin_hash = _pin_digest(pin)
    order.delivery_pin_expires_at = expires_at
    order.delivery_pin_attempts = 0
    order.delivery_pin_generated_at = now
    db.commit()
    return DeliveryPinOut(order_id=order.id, delivery_pin=pin, expires_at=expires_at)


def verify_delivery_pin(db: Session, *, rider_id: uuid.UUID, order_id: uuid.UUID, pin: str) -> Order:
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if not order or order.rider_id != rider_id:
        raise DeliveryOperationError("Assigned order not found")
    if order.status != OrderStatus.PICKED_UP:
        raise DeliveryOperationError("Mark the order picked up before verifying the delivery PIN")
    now = utcnow()
    expires_at = order.delivery_pin_expires_at
    if expires_at is not None and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if not order.delivery_proof_key:
        raise DeliveryOperationError("Upload a delivery proof photo before completing this delivery")
    if not order.delivery_pin_hash or expires_at is None or expires_at <= now:
        raise DeliveryOperationError("Ask the customer to generate a current delivery PIN")
    if order.delivery_pin_attempts >= 5:
        raise DeliveryOperationError("Too many incorrect attempts; ask the customer to regenerate the PIN")
    if not hmac.compare_digest(order.delivery_pin_hash, _pin_digest(pin)):
        order.delivery_pin_attempts += 1
        db.commit()
        raise DeliveryOperationError("Incorrect delivery PIN")
    order.status = OrderStatus.DELIVERED
    order.delivered_at = now
    order.delivery_pin_hash = None
    order.delivery_pin_expires_at = None
    # Cash orders settle when the PIN confirms handover; online payments are
    # settled at payment verification and this call is a no-op.
    ledger_service.settle_order(db, order=order)
    db.add(OrderStatusHistory(
        order_id=order.id,
        status=OrderStatus.DELIVERED,
        note="Delivery PIN verified",
        actor_id=rider_id,
    ))
    db.commit()
    db.refresh(order)
    return order


def _proof_root() -> Path:
    return Path(settings.DELIVERY_PROOF_DIR).resolve()


def proof_path(key: str) -> Path:
    root = _proof_root()
    path = (root / key).resolve()
    try:
        path.relative_to(root)
    except ValueError as exc:
        raise DeliveryOperationError("Invalid proof reference") from exc
    return path


async def upload_delivery_proof(db: Session, *, rider_id: uuid.UUID, order_id: uuid.UUID, upload: UploadFile) -> Order:
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if not order or order.rider_id != rider_id:
        raise DeliveryOperationError("Assigned order not found")
    if order.status not in (OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP):
        raise DeliveryOperationError("Proof can only be uploaded during an active delivery")
    content = await upload.read(settings.DELIVERY_PROOF_MAX_BYTES + 1)
    if not content or len(content) > settings.DELIVERY_PROOF_MAX_BYTES:
        raise DeliveryOperationError("Proof image is empty or exceeds the size limit")
    try:
        sanitized = file_security.sanitize_image(
            content,
            max_bytes=settings.DELIVERY_PROOF_MAX_BYTES,
            max_dimension=2048,
            output_quality=88,
        )
    except file_security.UploadSecurityError as exc:
        raise DeliveryOperationError(str(exc)) from exc
    content = sanitized.content
    extension = sanitized.extension
    key = f"{order_id}/{uuid.uuid4().hex}.{extension}"
    previous_key = order.delivery_proof_key
    path = proof_path(key)
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        with path.open("xb") as stored_file:
            stored_file.write(content)
    except OSError as exc:
        raise DeliveryOperationError("Proof storage is unavailable") from exc
    order.delivery_proof_key = key
    order.delivery_proof_uploaded_at = utcnow()
    order.delivery_proof_uploaded_by_id = rider_id
    try:
        db.commit()
    except Exception:
        path.unlink(missing_ok=True)
        raise
    if previous_key and previous_key != key:
        try:
            proof_path(previous_key).unlink(missing_ok=True)
        except (DeliveryOperationError, OSError):
            pass
    db.refresh(order)
    return order
