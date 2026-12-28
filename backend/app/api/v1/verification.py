from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import require_roles
from app.db.session import get_db
from app.models.base import utcnow
from app.models.enums import UserRole
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.verification import VerificationDocumentOut, VerificationOverviewOut
from app.services import notifications, verification_service

router = APIRouter(prefix="/verification", tags=["verification"])

VERIFIED_ROLES = Depends(require_roles(UserRole.RIDER, UserRole.VENDOR))


@router.get("", response_model=VerificationOverviewOut)
def get_my_verification(
    current_user: Annotated[User, VERIFIED_ROLES],
    db: Annotated[Session, Depends(get_db)],
) -> VerificationOverviewOut:
    required = verification_service.required_kinds(db, current_user)
    documents = verification_service.list_documents(db, user_id=current_user.id)
    return VerificationOverviewOut(
        required=[kind.value for kind in required],
        missing=verification_service.missing_required_kinds(db, current_user),
        documents=[VerificationDocumentOut.model_validate(document) for document in documents],
    )


@router.post(
    "/documents",
    response_model=VerificationDocumentOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_verification_document(
    current_user: Annotated[User, VERIFIED_ROLES],
    db: Annotated[Session, Depends(get_db)],
    background: BackgroundTasks,
    kind: Annotated[str, Form()],
    upload: Annotated[UploadFile, File()],
) -> VerificationDocumentOut:
    try:
        document = await verification_service.save_document(
            db, user=current_user, kind=kind, upload=upload
        )
    except verification_service.VerificationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if current_user.role == UserRole.VENDOR and current_user.application_submitted_at is None:
        current_user.application_submitted_at = utcnow()
        db.commit()
        vendor = db.scalar(select(Vendor).where(Vendor.owner_id == current_user.id))
        background.add_task(
            notifications.send_vendor_application_submitted,
            to=current_user.email,
            full_name=current_user.full_name,
            business_name=vendor.name if vendor else current_user.full_name,
        )
    return VerificationDocumentOut.model_validate(document)
