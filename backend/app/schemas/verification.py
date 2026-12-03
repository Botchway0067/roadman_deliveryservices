from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.models.enums import VerificationDocumentStatus


class VerificationDocumentOut(BaseModel):
    id: uuid.UUID
    kind: str
    status: str
    content_type: str
    size_bytes: int
    review_note: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class VerificationOverviewOut(BaseModel):
    required: list[str]
    missing: list[str]
    documents: list[VerificationDocumentOut]


class AdminVerificationDocumentOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    user_name: str | None = None
    user_email: str | None = None
    user_role: str | None = None
    vendor_name: str | None = None
    kind: str
    status: str
    review_note: str | None = None
    content_type: str
    size_bytes: int
    reviewed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class AdminVerificationReview(BaseModel):
    status: VerificationDocumentStatus
    note: str | None = Field(default=None, max_length=500)
