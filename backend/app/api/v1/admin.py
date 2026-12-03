from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.core.deps import require_roles
from app.db.session import get_db
from app.models.base import utcnow
from app.models.delivery import AdminAuditLog, DispatchOffer, DispatchWave, PartnerMode
from app.models.enums import DispatchOfferStatus, DispatchStatus, DispatchWaveStatus, OrderStatus, PartnerModeStatus, UserRole
from app.models.order import Order
from app.models.rider import RiderProfile
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.admin import (
    AdminOrderOut,
    AdminOverviewOut,
    AdminUserOut,
    AdminUserStatusUpdate,
    AdminVendorOut,
    AdminVendorStatusUpdate,
    AdminVendorVerificationUpdate,
)
from app.schemas.delivery import (
    AdminPartnerModeUpdate,
    AdminPartnerOut,
    AdminPartnerVerificationUpdate,
    DeliveryConfigOut,
    DeliveryConfigUpdate,
    DispatchMonitorOrderOut,
)
from app.services import delivery_config_service

router = APIRouter(prefix="/admin", tags=["admin"])

ADMIN_ONLY = Depends(require_roles(UserRole.ADMIN))

ACTIVE_ORDER_STATUSES = (
    OrderStatus.PLACED,
    OrderStatus.PAID,
    OrderStatus.ACCEPTED,
    OrderStatus.PREPARING,
    OrderStatus.READY,
    OrderStatus.RIDER_ASSIGNED,
    OrderStatus.PICKED_UP,
)


@router.get("/delivery/config", response_model=DeliveryConfigOut)
def get_delivery_configuration(
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> DeliveryConfigOut:
    return DeliveryConfigOut(
        policy=delivery_config_service.get_policy(db),
        modes=delivery_config_service.get_modes(db),
    )


@router.put("/delivery/config", response_model=DeliveryConfigOut)
def update_delivery_configuration(
    payload: DeliveryConfigUpdate,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> DeliveryConfigOut:
    try:
        policy, modes = delivery_config_service.update_configuration(db, payload, commit=False)
    except delivery_config_service.DeliveryConfigError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    db.add(AdminAuditLog(
        actor_id=current_user.id,
        action="delivery_config_updated",
        entity_type="dispatch_policy",
        entity_id=str(policy.id),
        details={"policy_version": policy.version, "mode_versions": {mode.mode.value: mode.version for mode in modes}},
    ))
    db.commit()
    return DeliveryConfigOut(policy=policy, modes=modes)


def _partner_to_out(db: Session, user: User, profile: RiderProfile | None) -> AdminPartnerOut:
    modes = list(db.scalars(
        select(PartnerMode)
        .where(PartnerMode.rider_profile_id == profile.id)
        .order_by(PartnerMode.mode)
    ).all()) if profile else []
    return AdminPartnerOut(
        user_id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        is_active=user.is_active,
        is_verified=user.is_verified,
        is_available=profile.is_available if profile else False,
        active_mode=profile.active_mode if profile else None,
        modes=modes,
    )


@router.get("/partners", response_model=list[AdminPartnerOut])
def list_delivery_partners(
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list[AdminPartnerOut]:
    users = list(db.scalars(
        select(User).where(User.role == UserRole.RIDER).order_by(User.created_at.desc())
    ).all())
    output: list[AdminPartnerOut] = []
    for user in users:
        profile = db.scalar(select(RiderProfile).where(RiderProfile.user_id == user.id))
        output.append(_partner_to_out(db, user, profile))
    return output


@router.patch("/partners/{user_id}/verification", response_model=AdminPartnerOut)
def update_partner_verification(
    user_id: uuid.UUID,
    payload: AdminPartnerVerificationUpdate,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> AdminPartnerOut:
    user = db.scalar(
        select(User).where(User.id == user_id, User.role == UserRole.RIDER).with_for_update()
    )
    if not user:
        raise HTTPException(status_code=404, detail="Partner not found")
    profile = db.scalar(
        select(RiderProfile).where(RiderProfile.user_id == user.id).with_for_update()
    )
    user.is_verified = payload.is_verified
    if profile:
        profile.is_verified = payload.is_verified
        if not payload.is_verified:
            profile.is_available = False
    db.add(AdminAuditLog(
        actor_id=current_user.id,
        action="partner_verification_updated",
        entity_type="user",
        entity_id=str(user.id),
        details={"is_verified": payload.is_verified},
    ))
    db.commit()
    return _partner_to_out(db, user, profile)


@router.patch("/partners/modes/{mode_id}", response_model=AdminPartnerOut)
def review_partner_mode(
    mode_id: uuid.UUID,
    payload: AdminPartnerModeUpdate,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> AdminPartnerOut:
    capability = db.scalar(select(PartnerMode).where(PartnerMode.id == mode_id).with_for_update())
    if not capability:
        raise HTTPException(status_code=404, detail="Partner mode not found")
    capability.status = payload.status
    capability.reviewed_at = utcnow()
    capability.reviewed_by_id = current_user.id
    profile = db.get(RiderProfile, capability.rider_profile_id)
    user = db.get(User, profile.user_id) if profile else None
    if profile and profile.active_mode == capability.mode and payload.status != PartnerModeStatus.APPROVED:
        profile.is_available = False
        profile.active_mode = None
    db.add(AdminAuditLog(
        actor_id=current_user.id,
        action="partner_mode_reviewed",
        entity_type="partner_mode",
        entity_id=str(capability.id),
        details={"status": payload.status.value, "note": payload.note},
    ))
    db.commit()
    return _partner_to_out(db, user, profile)


@router.get("/dispatch", response_model=list[DispatchMonitorOrderOut])
def list_dispatch_monitor(
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list[DispatchMonitorOrderOut]:
    rider_name = select(User.full_name).where(User.id == Order.rider_id).correlate(Order).scalar_subquery()
    active_offers = select(func.count(DispatchOffer.id)).where(
        DispatchOffer.order_id == Order.id,
        DispatchOffer.status == DispatchOfferStatus.PENDING,
    ).correlate(Order).scalar_subquery()
    completed_waves = select(func.count(DispatchWave.id)).where(
        DispatchWave.order_id == Order.id,
        DispatchWave.status == DispatchWaveStatus.COMPLETED,
    ).correlate(Order).scalar_subquery()
    rows = db.execute(
        select(
            Order.id.label("order_id"),
            Order.status,
            Order.dispatch_status,
            Order.delivery_mode,
            Order.delivery_priority,
            Order.dispatch_started_at,
            Order.dispatch_expires_at,
            active_offers.label("active_offer_count"),
            completed_waves.label("completed_wave_count"),
            rider_name.label("rider_name"),
            Order.pickup_address,
            Order.delivery_address,
        )
        .where(
            Order.quote_id.is_not(None),
            Order.dispatch_status.in_((
                DispatchStatus.SEARCHING,
                DispatchStatus.OFFERED,
                DispatchStatus.ASSIGNED,
                DispatchStatus.EXPIRED,
            )),
        )
        .order_by(Order.created_at.desc(), Order.id)
        .limit(100)
    ).mappings().all()
    return [DispatchMonitorOrderOut.model_validate(dict(row)) for row in rows]


@router.get("/overview", response_model=AdminOverviewOut)
def get_admin_overview(
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> AdminOverviewOut:
    role_counts = dict(
        db.execute(
            select(User.role, func.count(User.id)).group_by(User.role)
        ).all()
    )
    total_users = sum(role_counts.values())

    order_stats = db.execute(
        select(
            func.count(Order.id).label("total_orders"),
            func.sum(
                case((Order.status.in_(ACTIVE_ORDER_STATUSES), 1), else_=0)
            ).label("active_orders"),
            func.sum(
                case((Order.status == OrderStatus.DELIVERED, 1), else_=0)
            ).label("delivered_orders"),
            func.sum(
                case(
                    (
                        Order.status.in_(
                            (OrderStatus.DELIVERED, OrderStatus.COMPLETED)
                        ),
                        Order.total_pesewas,
                    ),
                    else_=0,
                )
            ).label("gross_sales_pesewas"),
        )
    ).one()

    active_vendors = db.scalar(
        select(func.count(Vendor.id)).where(Vendor.is_active.is_(True))
    )
    available_riders = db.scalar(
        select(func.count(RiderProfile.id)).where(
            RiderProfile.is_available.is_(True)
        )
    )

    return AdminOverviewOut(
        total_users=total_users,
        customers=role_counts.get(UserRole.CUSTOMER, 0),
        vendors=role_counts.get(UserRole.VENDOR, 0),
        riders=role_counts.get(UserRole.RIDER, 0),
        admins=role_counts.get(UserRole.ADMIN, 0),
        total_orders=order_stats.total_orders,
        active_orders=order_stats.active_orders or 0,
        delivered_orders=order_stats.delivered_orders or 0,
        gross_sales_pesewas=order_stats.gross_sales_pesewas or 0,
        active_vendors=active_vendors,
        available_riders=available_riders,
    )


@router.get("/users", response_model=list[AdminUserOut])
def list_admin_users(
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list[User]:
    stmt = select(User).order_by(User.created_at.desc(), User.id)
    return list(db.scalars(stmt).all())


@router.patch("/users/{user_id}/status", response_model=AdminUserOut)
def update_admin_user_status(
    user_id: uuid.UUID,
    payload: AdminUserStatusUpdate,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    if user_id == current_user.id and not payload.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot deactivate your own account",
        )

    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.is_active = payload.is_active
    if user.role == UserRole.RIDER and not payload.is_active:
        profile = db.scalar(select(RiderProfile).where(RiderProfile.user_id == user.id))
        if profile:
            profile.is_available = False
    db.add(AdminAuditLog(
        actor_id=current_user.id,
        action="user_status_updated",
        entity_type="user",
        entity_id=str(user.id),
        details={"is_active": payload.is_active},
    ))
    db.commit()
    db.refresh(user)
    return user


@router.get("/vendors", response_model=list[AdminVendorOut])
def list_admin_vendors(
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list[dict]:
    stmt = (
        select(
            Vendor.id,
            Vendor.name,
            Vendor.category,
            User.full_name.label("owner_name"),
            Vendor.is_active,
            Vendor.is_verified,
            Vendor.commission_rate,
            Vendor.created_at,
        )
        .join(User, Vendor.owner_id == User.id)
        .order_by(Vendor.created_at.desc(), Vendor.id)
    )
    return [dict(row) for row in db.execute(stmt).mappings().all()]


@router.patch(
    "/vendors/{vendor_id}/verification",
    response_model=AdminVendorOut,
)
def update_admin_vendor_verification(
    vendor_id: uuid.UUID,
    payload: AdminVendorVerificationUpdate,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    vendor = db.get(Vendor, vendor_id)
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found")
    vendor.is_verified = payload.is_verified
    db.add(AdminAuditLog(
        actor_id=current_user.id,
        action="vendor.verification",
        entity_type="vendor",
        entity_id=vendor.id,
        details={"is_verified": payload.is_verified, "note": payload.note},
    ))
    db.commit()
    return _vendor_to_out(db, vendor)


@router.patch("/vendors/{vendor_id}/status", response_model=AdminVendorOut)
def update_admin_vendor_status(
    vendor_id: uuid.UUID,
    payload: AdminVendorStatusUpdate,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    vendor = db.get(Vendor, vendor_id)
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found")
    vendor.is_active = payload.is_active
    if not payload.is_active:
        vendor.is_verified = False
    db.add(AdminAuditLog(
        actor_id=current_user.id,
        action="vendor.status",
        entity_type="vendor",
        entity_id=vendor.id,
        details={"is_active": payload.is_active, "note": payload.note},
    ))
    db.commit()
    return _vendor_to_out(db, vendor)


def _vendor_to_out(db: Session, vendor: Vendor) -> dict:
    row = db.execute(
        select(
            Vendor.id,
            Vendor.name,
            Vendor.category,
            User.full_name.label("owner_name"),
            Vendor.is_active,
            Vendor.is_verified,
            Vendor.commission_rate,
            Vendor.created_at,
        )
        .join(User, Vendor.owner_id == User.id)
        .where(Vendor.id == vendor.id)
    ).mappings().one()
    return dict(row)


@router.get("/orders", response_model=list[AdminOrderOut])
def list_admin_orders(
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list[dict]:
    customer = select(User.full_name).where(User.id == Order.customer_id).correlate(Order).scalar_subquery()
    vendor_name = select(Vendor.name).where(Vendor.id == Order.vendor_id).correlate(Order).scalar_subquery()
    rider_name = select(User.full_name).where(User.id == Order.rider_id).correlate(Order).scalar_subquery()
    stmt = (
        select(
            Order.id,
            Order.status,
            customer.label("customer_name"),
            vendor_name.label("vendor_name"),
            rider_name.label("rider_name"),
            Order.total_pesewas,
            Order.delivery_address,
            Order.created_at,
        )
        .order_by(Order.created_at.desc(), Order.id)
        .limit(100)
    )
    return [dict(row) for row in db.execute(stmt).mappings().all()]
