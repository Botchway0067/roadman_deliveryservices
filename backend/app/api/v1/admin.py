from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from fastapi.responses import FileResponse
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import require_roles
from app.db.session import get_db
from app.models.base import utcnow
from app.models.delivery import AdminAuditLog, DispatchOffer, DispatchWave, PartnerMode
from app.models.enums import (
    DispatchOfferStatus,
    DispatchStatus,
    DispatchWaveStatus,
    OrderStatus,
    PartnerModeStatus,
    UserRole,
    VendorVerificationStatus,
    VerificationDocumentStatus,
)
from app.models.order import Order
from app.models.rider import RiderProfile
from app.models.user import User
from app.models.vendor import Vendor
from app.models.verification import VerificationDocument
from app.schemas.admin import (
    AdminOrderOut,
    AdminOverviewOut,
    AdminUserEmailVerificationUpdate,
    AdminUserOut,
    AdminUserPhoneVerificationUpdate,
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
from app.schemas.verification import AdminVerificationDocumentOut, AdminVerificationReview
from app.services import delivery_config_service, delivery_operation_service, file_security, notifications, verification_service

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
        phone_verified=user.phone_verified,
        email_verified=user.email_verified,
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
    background: BackgroundTasks,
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
    if payload.is_verified:
        try:
            verification_service.ensure_requirements_met(db, user)
        except verification_service.VerificationError as exc:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    user.is_verified = payload.is_verified
    if not payload.is_verified:
        user.application_submitted_at = None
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
    background.add_task(
        notifications.send_partner_account_update,
        to=user.email,
        full_name=user.full_name,
        approved=payload.is_verified,
    )
    return _partner_to_out(db, user, profile)


@router.patch("/partners/modes/{mode_id}", response_model=AdminPartnerOut)
def review_partner_mode(
    mode_id: uuid.UUID,
    payload: AdminPartnerModeUpdate,
    background: BackgroundTasks,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> AdminPartnerOut:
    capability = db.scalar(select(PartnerMode).where(PartnerMode.id == mode_id).with_for_update())
    if not capability:
        raise HTTPException(status_code=404, detail="Partner mode not found")
    profile = db.get(RiderProfile, capability.rider_profile_id)
    user = db.get(User, profile.user_id) if profile else None
    if payload.status == PartnerModeStatus.APPROVED:
        if not user:
            raise HTTPException(status_code=404, detail="Partner not found")
        try:
            verification_service.ensure_mode_documents(db, user, capability.mode)
        except verification_service.VerificationError as exc:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    capability.status = payload.status
    capability.review_note = payload.note
    capability.reviewed_at = utcnow()
    capability.reviewed_by_id = current_user.id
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
    if user and payload.status != PartnerModeStatus.PENDING:
        background.add_task(
            notifications.send_partner_mode_update,
            to=user.email,
            full_name=user.full_name,
            mode=capability.mode.value,
            approved=payload.status == PartnerModeStatus.APPROVED,
            note=payload.note,
        )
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


@router.patch("/users/{user_id}/phone-verification", response_model=AdminUserOut)
def update_admin_user_phone_verification(
    user_id: uuid.UUID,
    payload: AdminUserPhoneVerificationUpdate,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if payload.is_verified and not user.phone:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Add a phone number before verifying it",
        )
    if payload.is_verified:
        user.phone_verified_at = utcnow()
        user.phone_otp_hash = None
        user.phone_otp_expires_at = None
        user.phone_otp_attempts = 0
    else:
        user.phone_verified_at = None
    db.add(AdminAuditLog(
        actor_id=current_user.id,
        action="user_phone_verification_updated",
        entity_type="user",
        entity_id=str(user.id),
        details={"phone_verified": payload.is_verified},
    ))
    db.commit()
    db.refresh(user)
    return user


@router.patch("/users/{user_id}/email-verification", response_model=AdminUserOut)
def update_admin_user_email_verification(
    user_id: uuid.UUID,
    payload: AdminUserEmailVerificationUpdate,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if payload.is_verified and not user.email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Add an email address before verifying it",
        )
    if payload.is_verified:
        user.email_verified_at = utcnow()
        user.email_otp_hash = None
        user.email_otp_expires_at = None
        user.email_otp_attempts = 0
    else:
        user.email_verified_at = None
    db.add(AdminAuditLog(
        actor_id=current_user.id,
        action="user_email_verification_updated",
        entity_type="user",
        entity_id=str(user.id),
        details={"email_verified": payload.is_verified},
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
            Vendor.verification_status,
            Vendor.verification_note,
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
    background: BackgroundTasks,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    vendor = db.get(Vendor, vendor_id)
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found")
    if payload.verification_status is None and payload.is_verified is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide verification_status or is_verified",
        )
    target_status = payload.verification_status or (
        VendorVerificationStatus.APPROVED if payload.is_verified else VendorVerificationStatus.PENDING
    )
    owner = db.get(User, vendor.owner_id)
    if target_status == VendorVerificationStatus.APPROVED:
        if not owner:
            raise HTTPException(status_code=404, detail="Vendor owner not found")
        try:
            verification_service.ensure_requirements_met(db, owner)
        except verification_service.VerificationError as exc:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    if target_status == VendorVerificationStatus.REJECTED and not (payload.note or "").strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Add a reason when rejecting a vendor",
        )
    vendor.verification_status = target_status.value
    vendor.is_verified = target_status == VendorVerificationStatus.APPROVED
    vendor.verification_note = payload.note
    if target_status == VendorVerificationStatus.REJECTED and owner:
        owner.application_submitted_at = None
    db.add(AdminAuditLog(
        actor_id=current_user.id,
        action="vendor.verification",
        entity_type="vendor",
        entity_id=vendor.id,
        details={"verification_status": target_status.value, "note": payload.note},
    ))
    db.commit()
    if owner and target_status in (
        VendorVerificationStatus.APPROVED,
        VendorVerificationStatus.REJECTED,
    ):
        background.add_task(
            notifications.send_vendor_verification_update,
            to=owner.email,
            full_name=owner.full_name,
            vendor_name=vendor.name,
            approved=target_status == VendorVerificationStatus.APPROVED,
            note=payload.note,
        )
    elif owner and target_status == VendorVerificationStatus.SUSPENDED:
        background.add_task(
            notifications.send_vendor_status_update,
            to=owner.email,
            full_name=owner.full_name,
            vendor_name=vendor.name,
            is_active=False,
            note=payload.note,
        )
    return _vendor_to_out(db, vendor)


@router.patch("/vendors/{vendor_id}/status", response_model=AdminVendorOut)
def update_admin_vendor_status(
    vendor_id: uuid.UUID,
    payload: AdminVendorStatusUpdate,
    background: BackgroundTasks,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    vendor = db.get(Vendor, vendor_id)
    if not vendor:
        raise HTTPException(status_code=404, detail="Vendor not found")
    vendor.is_active = payload.is_active
    if not payload.is_active:
        vendor.is_verified = False
        vendor.verification_status = VendorVerificationStatus.SUSPENDED.value
        vendor.verification_note = payload.note
    db.add(AdminAuditLog(
        actor_id=current_user.id,
        action="vendor.status",
        entity_type="vendor",
        entity_id=vendor.id,
        details={"is_active": payload.is_active, "note": payload.note},
    ))
    db.commit()
    owner = db.get(User, vendor.owner_id)
    if owner:
        background.add_task(
            notifications.send_vendor_status_update,
            to=owner.email,
            full_name=owner.full_name,
            vendor_name=vendor.name,
            is_active=payload.is_active,
            note=payload.note,
        )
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
            Vendor.verification_status,
            Vendor.verification_note,
            Vendor.commission_rate,
            Vendor.created_at,
        )
        .join(User, Vendor.owner_id == User.id)
        .where(Vendor.id == vendor.id)
    ).mappings().one()
    return dict(row)


@router.get("/verification", response_model=list[AdminVerificationDocumentOut])
def list_verification_documents(
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
    status_filter: Annotated[str | None, Query(alias="status")] = None,
    role: UserRole | None = None,
    user_id: uuid.UUID | None = None,
) -> list[AdminVerificationDocumentOut]:
    stmt = (
        select(VerificationDocument)
        .join(User, User.id == VerificationDocument.user_id)
    )
    if status_filter:
        stmt = stmt.where(VerificationDocument.status == status_filter)
    if role:
        stmt = stmt.where(User.role == role)
    if user_id:
        stmt = stmt.where(VerificationDocument.user_id == user_id)
    stmt = stmt.order_by(
        case((VerificationDocument.status == VerificationDocumentStatus.PENDING.value, 0), else_=1),
        VerificationDocument.created_at.desc(),
    ).limit(200)
    return [
        AdminVerificationDocumentOut(**verification_service.document_public(db, document))
        for document in db.scalars(stmt).all()
    ]


@router.get("/verification/{document_id}/file")
def get_verification_document_file(
    document_id: uuid.UUID,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    document = db.get(VerificationDocument, document_id)
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")
    try:
        path = verification_service.document_path(document.file_key)
    except verification_service.VerificationError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Document file is missing")
    try:
        safe = file_security.sanitize_verification_document(
            path.read_bytes(),
            max_bytes=settings.VERIFICATION_DOCUMENT_MAX_BYTES,
        )
    except (OSError, file_security.UploadSecurityError) as exc:
        raise HTTPException(status_code=422, detail="Document failed safety checks") from exc
    return Response(
        content=safe.content,
        media_type=safe.content_type,
        headers={
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "sandbox; default-src 'none'",
            "Content-Disposition": f'inline; filename="document-{document_id}.{safe.extension}"',
        },
    )


@router.patch("/verification/{document_id}", response_model=AdminVerificationDocumentOut)
def review_verification_document(
    document_id: uuid.UUID,
    payload: AdminVerificationReview,
    background: BackgroundTasks,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> AdminVerificationDocumentOut:
    document = db.get(VerificationDocument, document_id)
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")
    try:
        document = verification_service.review_document(
            db,
            document=document,
            status=payload.status,
            note=payload.note,
            reviewer_id=current_user.id,
        )
    except verification_service.VerificationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    db.add(AdminAuditLog(
        actor_id=current_user.id,
        action="verification.document_reviewed",
        entity_type="verification_document",
        entity_id=str(document.id),
        details={"status": document.status, "kind": document.kind, "note": payload.note},
    ))
    db.commit()
    owner = db.get(User, document.user_id)
    if owner:
        background.add_task(
            notifications.send_verification_document_reviewed,
            to=owner.email,
            full_name=owner.full_name,
            kind_label=verification_service.kind_label(document.kind),
            approved=document.status == VerificationDocumentStatus.APPROVED.value,
            note=document.review_note,
            role=owner.role.value,
        )
    return AdminVerificationDocumentOut(**verification_service.document_public(db, document))


@router.get("/orders/{order_id}/proof")
def get_order_delivery_proof(
    order_id: uuid.UUID,
    current_user: Annotated[User, ADMIN_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> FileResponse:
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if not order.delivery_proof_key:
        raise HTTPException(status_code=404, detail="No delivery proof uploaded")
    try:
        path = delivery_operation_service.proof_path(order.delivery_proof_key)
    except delivery_operation_service.DeliveryOperationError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Proof file is missing")
    media_type = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
    }.get(path.suffix.lower(), "application/octet-stream")
    return FileResponse(path, media_type=media_type, headers={"Cache-Control": "no-store"})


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
