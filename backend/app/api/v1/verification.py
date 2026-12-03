from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.deps import require_roles
from app.db.session import get_db
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.verification import VerificationDocumentOut, VerificationOverviewOut
from app.services import verification_service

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
    kind: Annotated[str, Form()],
    upload: Annotated[UploadFile, File()],
) -> VerificationDocumentOut:
    try:
        document = await verification_service.save_document(
            db, user=current_user, kind=kind, upload=upload
        )
    except verification_service.VerificationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return VerificationDocumentOut.model_validate(document)
