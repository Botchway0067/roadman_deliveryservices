from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.models.enums import UserRole, VendorCategory


class RegisterRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=128)
    phone: str | None = None
    role: UserRole = UserRole.CUSTOMER
    business_name: str | None = None
    vendor_category: VendorCategory | None = None

    @field_validator("role")
    @classmethod
    def reject_admin_registration(cls, role: UserRole) -> UserRole:
        if role not in (UserRole.CUSTOMER, UserRole.VENDOR, UserRole.RIDER):
            raise ValueError("Admin self-registration is not allowed")
        return role

    @model_validator(mode="after")
    def validate_vendor_category(self) -> "RegisterRequest":
        if self.role == UserRole.VENDOR and self.vendor_category is None:
            self.vendor_category = VendorCategory.FOOD
        if self.role != UserRole.VENDOR and self.vendor_category is not None:
            raise ValueError("Vendor category is only valid for vendor registration")
        return self


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"