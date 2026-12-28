from __future__ import annotations

import uuid
from datetime import timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response, UploadFile, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.deps import require_roles
from app.db.session import get_db
from app.models.base import utcnow
from app.models.delivery import PartnerMode
from app.models.enums import OrderStatus, PartnerModeStatus, UserRole
from app.models.order import Order, OrderStatusHistory
from app.models.rider import RiderProfile
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.delivery import (
    DeliveryPinVerify,
    RiderActiveModeUpdate,
    RiderOfferOut,
    RiderOnboardingUpdate,
)
from app.schemas.rider import (
    RiderAvailabilityUpdate,
    RiderEarningsOut,
    RiderJobOut,
    RiderJobStatusUpdate,
    RiderLocationUpdate,
    RiderProfileOut,
)
from app.services import (
    delivery_config_service,
    delivery_eligibility_service,
    delivery_operation_service,
    dispatch_service,
    notifications,
    rider_service,
)


router = APIRouter(prefix="/rider", tags=["rider"])
RIDER_ONLY = Depends(require_roles(UserRole.RIDER))
ACTIVE_STATUSES = (OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP)


def _get_or_create_profile(db: Session, user: User) -> RiderProfile:
    profile = db.scalar(select(RiderProfile).where(RiderProfile.user_id == user.id))
    if profile:
        return profile
    profile = RiderProfile(user_id=user.id, is_available=False, is_verified=False)
    db.add(profile)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        profile = db.scalar(select(RiderProfile).where(RiderProfile.user_id == user.id))
        if not profile:
            raise
    db.refresh(profile)
    return profile


def _profile_response(db: Session, profile: RiderProfile) -> RiderProfileOut:
    modes = list(db.scalars(
        select(PartnerMode).where(PartnerMode.rider_profile_id == profile.id).order_by(PartnerMode.mode)
    ).all())
    return RiderProfileOut(
        id=profile.id,
        user_id=profile.user_id,
        vehicle_type=profile.vehicle_type,
        plate_number=profile.plate_number,
        active_mode=profile.active_mode,
        building_reference=profile.building_reference,
        compound_name=profile.compound_name,
        is_available=profile.is_available,
        is_verified=profile.is_verified,
        latitude=profile.latitude,
        longitude=profile.longitude,
        location_updated_at=profile.location_updated_at,
        modes=modes,
    )


def _job_to_out(order: Order, profile: RiderProfile | None = None) -> RiderJobOut:
    distance = rider_service.distance_to_order(profile, order) if profile else None
    customer = order.customer
    vendor_owner = order.vendor.owner if order.vendor else None
    # Exact door details and the customer's number are withheld until the
    # parcel is in hand, so a bike cannot be used to scout a home beforehand.
    masked = order.status == OrderStatus.RIDER_ASSIGNED
    return RiderJobOut(
        id=order.id,
        status=order.status.value,
        vendor_name=order.vendor.name,
        vendor_phone=vendor_owner.phone if vendor_owner else None,
        customer_name=customer.full_name if customer else None,
        customer_phone=None if masked or not customer else customer.phone,
        payment_method=order.payment_method,
        pickup_address=order.pickup_address,
        pickup_landmark=order.pickup_landmark,
        pickup_instructions=order.pickup_instructions,
        pickup_building_reference=order.pickup_building_reference,
        delivery_address=order.delivery_address,
        delivery_notes=order.delivery_notes,
        delivery_latitude=None if masked else order.delivery_latitude,
        delivery_longitude=None if masked else order.delivery_longitude,
        building_name=None if masked else order.building_name,
        building_reference=None if masked else order.building_reference,
        compound_name=None if masked else order.compound_name,
        unit_number=None if masked else order.unit_number,
        floor=None if masked else order.floor,
        entrance=None if masked else order.entrance,
        destination_landmark=None if masked else order.destination_landmark,
        distance_km=round(distance, 2) if distance is not None else None,
        total_pesewas=order.total_pesewas,
        delivery_fee_pesewas=order.delivery_fee_pesewas,
        partner_compensation_pesewas=order.partner_compensation_pesewas,
        delivery_proof_uploaded_at=order.delivery_proof_uploaded_at,
        items=[{"product_name": item.product_name, "quantity": item.quantity} for item in order.items],
        created_at=order.created_at,
    )


@router.get("/profile", response_model=RiderProfileOut)
def get_rider_profile(
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> RiderProfileOut:
    return _profile_response(db, _get_or_create_profile(db, current_user))


@router.patch("/profile/onboarding", response_model=RiderProfileOut)
def update_rider_onboarding(
    payload: RiderOnboardingUpdate,
    background: BackgroundTasks,
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> RiderProfileOut:
    profile = _get_or_create_profile(db, current_user)
    profile.vehicle_type = payload.vehicle_type
    profile.plate_number = payload.plate_number
    profile.building_reference = payload.building_reference
    profile.compound_name = payload.compound_name
    profile.active_mode = payload.active_mode
    profile.is_available = False
    for mode_input in payload.modes:
        capability = db.scalar(select(PartnerMode).where(
            PartnerMode.rider_profile_id == profile.id,
            PartnerMode.mode == mode_input.mode,
        ))
        if capability is None:
            capability = PartnerMode(rider_profile_id=profile.id, mode=mode_input.mode)
            db.add(capability)
        capability.status = PartnerModeStatus.PENDING
        capability.reviewed_at = None
        capability.reviewed_by_id = None
        for field, value in mode_input.model_dump().items():
            if field != "mode":
                setattr(capability, field, value)
    first_submission = current_user.application_submitted_at is None
    if first_submission:
        current_user.application_submitted_at = utcnow()
    db.commit()
    db.refresh(profile)
    if first_submission:
        background.add_task(
            notifications.send_rider_application_submitted,
            to=current_user.email,
            full_name=current_user.full_name,
        )
    return _profile_response(db, profile)


@router.patch("/profile/mode", response_model=RiderProfileOut)
def update_rider_active_mode(
    payload: RiderActiveModeUpdate,
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> RiderProfileOut:
    profile = _get_or_create_profile(db, current_user)
    capability = db.scalar(select(PartnerMode).where(
        PartnerMode.rider_profile_id == profile.id,
        PartnerMode.mode == payload.active_mode,
        PartnerMode.status == PartnerModeStatus.APPROVED,
    ))
    if not capability:
        raise HTTPException(status_code=409, detail="This mode has not been approved")
    profile.active_mode = payload.active_mode
    db.commit()
    db.refresh(profile)
    return _profile_response(db, profile)


@router.patch("/profile/location", response_model=RiderProfileOut)
def update_rider_location(
    payload: RiderLocationUpdate,
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> RiderProfileOut:
    profile = _get_or_create_profile(db, current_user)
    policy = delivery_config_service.get_policy(db)
    now = utcnow()
    if profile.location_updated_at:
        updated_at = profile.location_updated_at
        if updated_at.tzinfo is None:
            updated_at = updated_at.replace(tzinfo=timezone.utc)
        age = (now - updated_at).total_seconds()
        changed = profile.latitude != payload.latitude or profile.longitude != payload.longitude
        if changed and age < policy.location_min_interval_seconds:
            raise HTTPException(status_code=429, detail="Location updates are too frequent")
    profile.latitude = payload.latitude
    profile.longitude = payload.longitude
    profile.location_updated_at = now
    db.commit()
    db.refresh(profile)
    return _profile_response(db, profile)


@router.patch("/profile/availability", response_model=RiderProfileOut)
def update_rider_availability(
    payload: RiderAvailabilityUpdate,
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> RiderProfileOut:
    profile = _get_or_create_profile(db, current_user)
    if payload.is_available:
        policy = delivery_config_service.get_policy(db)
        age = delivery_eligibility_service.location_age_seconds(profile)
        capability = db.scalar(select(PartnerMode).where(
            PartnerMode.rider_profile_id == profile.id,
            PartnerMode.mode == profile.active_mode,
            PartnerMode.status == PartnerModeStatus.APPROVED,
        )) if profile.active_mode else None
        if not current_user.is_verified or not profile.is_verified or not capability:
            raise HTTPException(status_code=409, detail="Your account and active mode must be verified")
        if age is None or age > policy.location_max_age_seconds:
            raise HTTPException(status_code=409, detail="Update your GPS location before becoming available")
    profile.is_available = payload.is_available
    db.commit()
    db.refresh(profile)
    return _profile_response(db, profile)


@router.get("/offers", response_model=list[RiderOfferOut])
def list_rider_offers(
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list[RiderOfferOut]:
    return dispatch_service.list_rider_offers(db, rider_id=current_user.id)


@router.post("/offers/{offer_id}/accept", response_model=RiderJobOut)
def accept_rider_offer(
    offer_id: uuid.UUID,
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> RiderJobOut:
    try:
        order = dispatch_service.accept_offer(db, rider_id=current_user.id, offer_id=offer_id)
    except dispatch_service.DispatchConflict as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except dispatch_service.DispatchError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    profile = db.scalar(select(RiderProfile).where(RiderProfile.user_id == current_user.id))
    return _job_to_out(order, profile)


@router.post("/offers/{offer_id}/decline", status_code=status.HTTP_204_NO_CONTENT)
def decline_rider_offer(
    offer_id: uuid.UUID,
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    try:
        dispatch_service.decline_offer(db, rider_id=current_user.id, offer_id=offer_id)
    except dispatch_service.DispatchConflict as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except dispatch_service.DispatchError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/jobs", response_model=list[RiderJobOut])
def list_rider_jobs(
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list[RiderJobOut]:
    profile = db.scalar(select(RiderProfile).where(RiderProfile.user_id == current_user.id))
    delivered_id_row_number = (
        select(
            Order.id.label("order_id"),
            func.row_number().over(
                partition_by=Order.rider_id,
                order_by=(Order.created_at.desc(), Order.id.desc()),
            ).label("row_number"),
        )
        .where(Order.rider_id == current_user.id, Order.status == OrderStatus.DELIVERED)
        .subquery()
    )
    recent_delivered_ids = select(delivered_id_row_number.c.order_id).where(
        delivered_id_row_number.c.row_number <= 20
    )
    stmt = (
        select(Order)
        .join(Vendor, Order.vendor_id == Vendor.id)
        .where(
            Order.rider_id == current_user.id,
            or_(Order.status.in_(ACTIVE_STATUSES), Order.id.in_(recent_delivered_ids)),
        )
        .options(selectinload(Order.items), selectinload(Order.vendor))
        .order_by(Order.created_at.desc(), Order.id.desc())
    )
    return [_job_to_out(order, profile) for order in db.scalars(stmt).all()]


@router.get("/earnings", response_model=RiderEarningsOut)
def get_rider_earnings(
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
    days: int = 7,
) -> RiderEarningsOut:
    days = max(1, min(days, 90))
    delivered = (OrderStatus.DELIVERED, OrderStatus.COMPLETED)
    rows = db.execute(
        select(Order.partner_compensation_pesewas, Order.delivered_at).where(
            Order.rider_id == current_user.id,
            Order.status.in_(delivered),
            Order.delivered_at.is_not(None),
        )
    ).all()
    now = utcnow()
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    window_start = now - timedelta(days=days)

    today = last_days = total = 0
    today_count = last_days_count = 0
    for compensation, delivered_at in rows:
        at = delivered_at
        if at.tzinfo is None:
            at = at.replace(tzinfo=timezone.utc)
        amount = compensation or 0
        total += amount
        if at >= window_start:
            last_days += amount
            last_days_count += 1
        if at >= day_start:
            today += amount
            today_count += 1

    return RiderEarningsOut(
        today_pesewas=today,
        last_days_pesewas=last_days,
        total_pesewas=total,
        delivered_today=today_count,
        delivered_last_days=last_days_count,
        delivered_total=len(rows),
        days=days,
    )


@router.patch("/jobs/{order_id}/status", response_model=RiderJobOut)
def update_rider_job_status(
    order_id: uuid.UUID,
    payload: RiderJobStatusUpdate,
    background: BackgroundTasks,
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> RiderJobOut:
    try:
        target_status = payload.target_status
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    order = db.scalar(
        select(Order)
        .where(Order.id == order_id, Order.rider_id == current_user.id)
        .options(selectinload(Order.items), selectinload(Order.vendor))
        .with_for_update()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Assigned job not found")
    if order.status != OrderStatus.RIDER_ASSIGNED or target_status != OrderStatus.PICKED_UP:
        raise HTTPException(status_code=409, detail="Only an assigned order can be marked picked up")
    order.status = target_status
    db.add(OrderStatusHistory(
        order_id=order.id,
        status=target_status,
        note="Partner marked picked up",
        actor_id=current_user.id,
    ))
    db.commit()
    background.add_task(notifications.notify_order_event, order.id, "picked_up")
    return _job_to_out(order)


@router.post("/jobs/{order_id}/verify-pin", response_model=RiderJobOut)
def verify_rider_delivery_pin(
    order_id: uuid.UUID,
    payload: DeliveryPinVerify,
    background: BackgroundTasks,
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> RiderJobOut:
    try:
        order = delivery_operation_service.verify_delivery_pin(
            db,
            rider_id=current_user.id,
            order_id=order_id,
            pin=payload.delivery_pin,
        )
    except delivery_operation_service.DeliveryOperationError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    background.add_task(notifications.notify_order_event, order.id, "delivered")
    return _job_to_out(order)


@router.post("/jobs/{order_id}/proof", response_model=RiderJobOut)
async def upload_rider_delivery_proof(
    order_id: uuid.UUID,
    upload: UploadFile,
    current_user: Annotated[User, RIDER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> RiderJobOut:
    try:
        order = await delivery_operation_service.upload_delivery_proof(
            db,
            rider_id=current_user.id,
            order_id=order_id,
            upload=upload,
        )
    except delivery_operation_service.DeliveryOperationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return _job_to_out(order)
