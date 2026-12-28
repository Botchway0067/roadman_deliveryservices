import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field

from app.models.enums import UserRole, VendorCategory, VendorVerificationStatus


class AdminOverviewOut(BaseModel):
    total_users: int
    customers: int
    vendors: int
    riders: int
    admins: int
    total_orders: int
    active_orders: int
    delivered_orders: int
    gross_sales_pesewas: int
    active_vendors: int
    available_riders: int


class AdminUserOut(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    role: UserRole
    is_active: bool
    is_verified: bool
    phone_verified: bool = False
    email_verified: bool = False
    created_at: datetime

    model_config = {"from_attributes": True}


class AdminUserStatusUpdate(BaseModel):
    is_active: bool


class AdminUserPhoneVerificationUpdate(BaseModel):
    is_verified: bool = True


class AdminUserEmailVerificationUpdate(BaseModel):
    is_verified: bool = True


class AdminVendorOut(BaseModel):
    id: uuid.UUID
    name: str
    category: VendorCategory
    owner_name: str
    is_active: bool
    is_verified: bool
    verification_status: str = "pending"
    verification_note: str | None = None
    commission_rate: Decimal
    created_at: datetime

    model_config = {"from_attributes": True}


class AdminVendorVerificationUpdate(BaseModel):
    is_verified: bool | None = None
    verification_status: VendorVerificationStatus | None = None
    note: str | None = Field(default=None, max_length=500)


class AdminVendorStatusUpdate(BaseModel):
    is_active: bool
    note: str | None = None


class AdminOrderOut(BaseModel):
    id: uuid.UUID
    status: str
    customer_name: str
    vendor_name: str
    rider_name: str | None
    total_pesewas: int
    delivery_address: str
    created_at: datetime

    model_config = {"from_attributes": True}
