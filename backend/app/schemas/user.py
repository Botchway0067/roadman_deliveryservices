import uuid
from datetime import datetime

from pydantic import BaseModel, EmailStr


class UserOut(BaseModel):
    id: uuid.UUID
    email: EmailStr
    full_name: str
    phone: str | None = None
    role: str
    is_active: bool
    is_verified: bool = False
    phone_verified: bool = False
    phone_verified_at: datetime | None = None
    email_verified: bool = False
    email_verified_at: datetime | None = None

    model_config = {"from_attributes": True}
