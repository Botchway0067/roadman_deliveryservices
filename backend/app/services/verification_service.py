from __future__ import annotations

import uuid
from datetime import datetime
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.base import utcnow
from app.models.delivery import PartnerMode
from app.models.enums import (
    DeliveryMode,
    PartnerModeStatus,
    UserRole,
    VerificationDocumentKind,
    VerificationDocumentStatus,
)
from app.models.rider import RiderProfile
from app.models.user import User
from app.models.verification import VerificationDocument
from app.models.vendor import Vendor

RIDER_BASE_KINDS = (
    VerificationDocumentKind.GHANA_CARD_FRONT,
    VerificationDocumentKind.GHANA_CARD_BACK,
    VerificationDocumentKind.SELFIE,
)
RIDER_VEHICLE_KINDS = (
    VerificationDocumentKind.DRIVER_LICENCE,
    VerificationDocumentKind.VEHICLE_REGISTRATION,
    VerificationDocumentKind.INSURANCE,
)
VENDOR_KINDS = (
    VerificationDocumentKind.BUSINESS_REGISTRATION,
    VerificationDocumentKind.CATEGORY_LICENCE,
    VerificationDocumentKind.PREMISES_PHOTO,
)

ALLOWED_KINDS = {
    UserRole.RIDER: set(RIDER_BASE_KINDS) | set(RIDER_VEHICLE_KINDS),
    UserRole.VENDOR: set(VENDOR_KINDS),
}

KIND_LABELS = {
    VerificationDocumentKind.GHANA_CARD_FRONT: "Ghana Card (front)",
    VerificationDocumentKind.GHANA_CARD_BACK: "Ghana Card (back)",
    VerificationDocumentKind.SELFIE: "Selfie holding Ghana Card",
    VerificationDocumentKind.DRIVER_LICENCE: "Driver's licence",
    VerificationDocumentKind.VEHICLE_REGISTRATION: "Vehicle registration",
    VerificationDocumentKind.INSURANCE: "Vehicle insurance",
    VerificationDocumentKind.BUSINESS_REGISTRATION: "Business registration",
    VerificationDocumentKind.CATEGORY_LICENCE: "Category licence",
    VerificationDocumentKind.PREMISES_PHOTO: "Premises photo",
}


class VerificationError(ValueError):
    pass


def kind_label(kind: str) -> str:
    try:
        return KIND_LABELS[VerificationDocumentKind(kind)]
    except ValueError:
        return kind.replace("_", " ").title()


def _root() -> Path:
    return Path(settings.VERIFICATION_DOCUMENT_DIR).resolve()


def document_path(key: str) -> Path:
    root = _root()
    path = (root / key).resolve()
    try:
        path.relative_to(root)
    except ValueError as exc:
        raise VerificationError("Invalid document reference") from exc
    return path


def _detect_extension(content: bytes) -> tuple[str, str] | None:
    if content.startswith(b"\xff\xd8\xff"):
        return "jpg", "image/jpeg"
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png", "image/png"
    if content.startswith(b"RIFF") and content[8:12] == b"WEBP":
        return "webp", "image/webp"
    if content.startswith(b"%PDF"):
        return "pdf", "application/pdf"
    return None


def allowed_kinds_for(user: User) -> set[str]:
    kinds = ALLOWED_KINDS.get(user.role, set())
    return {kind.value for kind in kinds}


def _vehicle_modes(db: Session, user: User) -> set[DeliveryMode]:
    profile = db.scalar(select(RiderProfile).where(RiderProfile.user_id == user.id))
    if not profile:
        return set()
    return set(db.scalars(
        select(PartnerMode.mode).where(
            PartnerMode.rider_profile_id == profile.id,
            PartnerMode.status != PartnerModeStatus.REJECTED,
        )
    ).all())


def required_kinds(db: Session, user: User) -> list[VerificationDocumentKind]:
    if user.role == UserRole.VENDOR:
        return list(VENDOR_KINDS)
    if user.role != UserRole.RIDER:
        return []
    required = list(RIDER_BASE_KINDS)
    if _vehicle_modes(db, user) & {DeliveryMode.MOTO, DeliveryMode.DRIVE}:
        required.extend(RIDER_VEHICLE_KINDS)
    return required


def missing_required_kinds(db: Session, user: User) -> list[str]:
    approved = set(db.scalars(
        select(VerificationDocument.kind).where(
            VerificationDocument.user_id == user.id,
            VerificationDocument.status == VerificationDocumentStatus.APPROVED.value,
        )
    ).all())
    return [
        KIND_LABELS.get(kind, kind.value)
        for kind in required_kinds(db, user)
        if kind.value not in approved
    ]


def ensure_requirements_met(db: Session, user: User) -> None:
    missing = missing_required_kinds(db, user)
    if missing:
        raise VerificationError(
            "Approve these documents first: " + ", ".join(missing)
        )


def ensure_mode_documents(db: Session, user: User, mode: DeliveryMode) -> None:
    required = list(RIDER_BASE_KINDS)
    if mode in (DeliveryMode.MOTO, DeliveryMode.DRIVE):
        required.extend(RIDER_VEHICLE_KINDS)
    approved = set(db.scalars(
        select(VerificationDocument.kind).where(
            VerificationDocument.user_id == user.id,
            VerificationDocument.status == VerificationDocumentStatus.APPROVED.value,
        )
    ).all())
    missing = [
        KIND_LABELS.get(kind, kind.value) for kind in required if kind.value not in approved
    ]
    if missing:
        raise VerificationError("Approve these documents first: " + ", ".join(missing))


def list_documents(db: Session, *, user_id: uuid.UUID) -> list[VerificationDocument]:
    return list(db.scalars(
        select(VerificationDocument)
        .where(VerificationDocument.user_id == user_id)
        .order_by(VerificationDocument.kind)
    ).all())


async def save_document(
    db: Session,
    *,
    user: User,
    kind: str,
    upload: UploadFile,
) -> VerificationDocument:
    if kind not in allowed_kinds_for(user):
        raise VerificationError("This document type is not accepted for your account")
    content = await upload.read(settings.VERIFICATION_DOCUMENT_MAX_BYTES + 1)
    if not content or len(content) > settings.VERIFICATION_DOCUMENT_MAX_BYTES:
        raise VerificationError("Document is empty or exceeds the size limit")
    detected = _detect_extension(content)
    if not detected:
        raise VerificationError("Upload a JPEG, PNG, WebP image or PDF")
    extension, content_type = detected

    existing = db.scalar(
        select(VerificationDocument)
        .where(VerificationDocument.user_id == user.id, VerificationDocument.kind == kind)
        .with_for_update()
    )
    key = f"{user.id}/{kind}-{uuid.uuid4().hex}.{extension}"
    path = document_path(key)
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        with path.open("xb") as stored_file:
            stored_file.write(content)
    except OSError as exc:
        raise VerificationError("Document storage is unavailable") from exc

    previous_key = existing.file_key if existing else None
    if existing:
        document = existing
        document.file_key = key
        document.content_type = content_type
        document.size_bytes = len(content)
        document.status = VerificationDocumentStatus.PENDING.value
        document.review_note = None
        document.reviewed_at = None
        document.reviewed_by_id = None
    else:
        document = VerificationDocument(
            user_id=user.id,
            kind=kind,
            file_key=key,
            content_type=content_type,
            size_bytes=len(content),
            status=VerificationDocumentStatus.PENDING.value,
        )
        db.add(document)
    try:
        db.commit()
    except Exception:
        path.unlink(missing_ok=True)
        raise
    if previous_key and previous_key != key:
        try:
            document_path(previous_key).unlink(missing_ok=True)
        except (VerificationError, OSError):
            pass
    db.refresh(document)
    return document


def review_document(
    db: Session,
    *,
    document: VerificationDocument,
    status: VerificationDocumentStatus,
    note: str | None,
    reviewer_id: uuid.UUID,
) -> VerificationDocument:
    if status == VerificationDocumentStatus.PENDING:
        raise VerificationError("Choose approved or rejected")
    if status == VerificationDocumentStatus.REJECTED and not (note or "").strip():
        raise VerificationError("Add a reason when rejecting a document")
    document.status = status.value
    document.review_note = note
    document.reviewed_at = utcnow()
    document.reviewed_by_id = reviewer_id
    db.commit()
    db.refresh(document)
    return document


def document_public(db: Session, document: VerificationDocument) -> dict:
    user = db.get(User, document.user_id)
    vendor = db.scalar(select(Vendor).where(Vendor.owner_id == document.user_id))
    return {
        "id": document.id,
        "user_id": document.user_id,
        "user_name": user.full_name if user else None,
        "user_email": user.email if user else None,
        "user_role": user.role.value if user else None,
        "vendor_name": vendor.name if vendor else None,
        "kind": document.kind,
        "status": document.status,
        "review_note": document.review_note,
        "content_type": document.content_type,
        "size_bytes": document.size_bytes,
        "reviewed_at": document.reviewed_at,
        "created_at": document.created_at,
        "updated_at": document.updated_at,
    }
