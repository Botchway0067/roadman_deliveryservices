import uuid

from pydantic import BaseModel, EmailStr


class UserOut(BaseModel):
    id: uuid.UUID
    email: EmailStr
    full_name: str
    phone: str | None = None
    role: str
    is_active: bool
    is_verified: bool = False

    model_config = {"from_attributes": True}