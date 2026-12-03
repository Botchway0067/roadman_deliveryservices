from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from datetime import timedelta, timezone
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.base import utcnow
from app.models.delivery import DeliveryQuote
from app.models.enums import OrderStatus
from app.models.order import Order, OrderStatusHistory
from app.models.rider import RiderProfile
from app.models.user import User
from app.schemas.delivery import DeliveryPinOut, DeliveryTrackingOut
from app.services import delivery_eligibility_service, ledger_service


class DeliveryOperationError(ValueError):
    pass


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


def get_tracking(db: Session, *, customer_id: uuid.UUID, order_id: uuid.UUID) -> DeliveryTrackingOut:
    order = db.get(Order, order_id)
    if not order or order.customer_id != customer_id:
        raise DeliveryOperationError("Order not found")
    partner_name = None
    partner_mode = None
    partner_latitude = None
    partner_longitude = None
    partner_location_updated_at = None
    if order.rider_id and order.status in (OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP):
        partner = db.get(User, order.rider_id)
        profile = db.scalar(select(RiderProfile).where(RiderProfile.user_id == order.rider_id))
        partner_name = partner.full_name if partner else None
        partner_mode = profile.active_mode if profile else None
        if profile:
            age = delivery_eligibility_service.location_age_seconds(profile)
            if age is not None and age <= _policy_for_order(db, order)["location_max_age_seconds"]:
                partner_latitude = profile.latitude
                partner_longitude = profile.longitude
                partner_location_updated_at = profile.location_updated_at
    return DeliveryTrackingOut(
        order_id=order.id,
        status=order.status.value,
        delivery_mode=order.delivery_mode,
        delivery_priority=order.delivery_priority,
        dispatch_status=order.dispatch_status,
        estimated_delivery_minutes=order.estimated_delivery_minutes,
        partner_name=partner_name,
        partner_mode=partner_mode,
        partner_latitude=partner_latitude,
        partner_longitude=partner_longitude,
        partner_location_updated_at=partner_location_updated_at,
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
    extension = None
    if content.startswith(b"\xff\xd8\xff"):
        extension = "jpg"
    elif content.startswith(b"\x89PNG\r\n\x1a\n"):
        extension = "png"
    elif content.startswith(b"RIFF") and content[8:12] == b"WEBP":
        extension = "webp"
    if not extension:
        raise DeliveryOperationError("Proof must be a JPEG, PNG, or WebP image")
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
