from datetime import datetime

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


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=10)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def reject_same_password(self) -> "ChangePasswordRequest":
        if self.current_password == self.new_password:
            raise ValueError("New password must be different from the current password")
        return self


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class PhoneUpdate(BaseModel):
    phone: str = Field(min_length=7, max_length=32)


class PhoneOtpOut(BaseModel):
    message: str
    expires_at: datetime
    dev_code: str | None = None


class PhoneOtpVerify(BaseModel):
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class EmailOtpOut(BaseModel):
    message: str
    expires_at: datetime
    dev_code: str | None = None


class EmailOtpVerify(BaseModel):
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetRequestOut(BaseModel):
    message: str
    dev_token: str | None = None


class PasswordResetConfirm(BaseModel):
    token: str = Field(min_length=10, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)