import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.image_urls import normalize_image_url
from app.core.package_sizes import UNSPECIFIED, normalize_package_size
from app.models.enums import OrderStatus, PaymentMethod, VendorCategory


def _normalize_package_size_field(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = normalize_package_size(value)
    return None if normalized == UNSPECIFIED else normalized

IMAGE_PREFIXES = ("http://", "https://", "/")


def _validate_image_url(value: str | None) -> str | None:
    value = normalize_image_url(value)
    if value and not value.startswith(IMAGE_PREFIXES):
        raise ValueError("Image URL must start with https://, http://, or /")
    return value


def _normalize_image_url(value: str | None) -> str | None:
    return normalize_image_url(value)


class VendorProfileOut(BaseModel):
    id: uuid.UUID
    name: str
    category: VendorCategory
    slug: str
    description: str | None
    image_url: str | None
    address: str | None
    pickup_latitude: float | None = None
    pickup_longitude: float | None = None
    pickup_landmark: str | None = None
    pickup_instructions: str | None = None
    building_name: str | None = None
    building_reference: str | None = None
    compound_name: str | None = None
    commission_rate: Decimal
    is_active: bool
    is_verified: bool

    model_config = {"from_attributes": True}

    @field_validator("image_url")
    @classmethod
    def normalize(cls, value: str | None) -> str | None:
        return _normalize_image_url(value)


class VendorProductOut(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    category: str | None
    price_pesewas: int
    image_url: str | None
    is_available: bool
    is_active: bool
    stock_quantity: int | None
    weight_kg: float | None = None
    package_size: str | None = None
    is_fragile: bool = False

    model_config = {"from_attributes": True}

    @field_validator("image_url")
    @classmethod
    def normalize(cls, value: str | None) -> str | None:
        return _normalize_image_url(value)

    @field_validator("package_size")
    @classmethod
    def normalize_package_size(cls, value: str | None) -> str | None:
        return _normalize_package_size_field(value)


class VendorPickupUpdate(BaseModel):
    address: str | None = Field(default=None, max_length=255)
    pickup_latitude: float | None = Field(default=None, ge=-90, le=90)
    pickup_longitude: float | None = Field(default=None, ge=-180, le=180)
    pickup_landmark: str | None = Field(default=None, max_length=255)
    pickup_instructions: str | None = Field(default=None, max_length=1000)
    building_name: str | None = Field(default=None, max_length=160)
    building_reference: str | None = Field(default=None, max_length=80)
    compound_name: str | None = Field(default=None, max_length=160)

    @model_validator(mode="after")
    def validate_location(self) -> "VendorPickupUpdate":
        if (self.pickup_latitude is None) != (self.pickup_longitude is None):
            raise ValueError("Pickup latitude and longitude must be provided together")
        if self.pickup_latitude == 0 and self.pickup_longitude == 0:
            raise ValueError("A real pickup location is required")
        return self


class ProductFulfillmentUpdate(BaseModel):
    weight_kg: float | None = Field(default=None, ge=0, le=500)
    package_size: str | None = Field(default=None, max_length=24)
    is_fragile: bool = False

    @field_validator("package_size")
    @classmethod
    def normalize_package_size(cls, value: str | None) -> str | None:
        return _normalize_package_size_field(value)


class VendorProductCreate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str | None = Field(default=None, max_length=2000)
    category: str | None = Field(default=None, max_length=80)
    price_pesewas: int = Field(gt=0, le=10_000_000)
    image_url: str | None = Field(default=None, max_length=500)
    is_available: bool = True
    stock_quantity: int | None = Field(default=None, ge=0)
    weight_kg: float | None = Field(default=None, ge=0, le=500)
    package_size: str | None = Field(default=None, max_length=24)
    is_fragile: bool = False

    @field_validator("image_url")
    @classmethod
    def validate_image_url(cls, value: str | None) -> str | None:
        return _validate_image_url(value)

    @field_validator("package_size")
    @classmethod
    def normalize_package_size(cls, value: str | None) -> str | None:
        return _normalize_package_size_field(value)


class VendorProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=140)
    description: str | None = Field(default=None, max_length=2000)
    category: str | None = Field(default=None, max_length=80)
    price_pesewas: int | None = Field(default=None, gt=0, le=10_000_000)
    image_url: str | None = Field(default=None, max_length=500)
    is_available: bool | None = None
    stock_quantity: int | None = Field(default=None, ge=0)
    weight_kg: float | None = Field(default=None, ge=0, le=500)
    package_size: str | None = Field(default=None, max_length=24)
    is_fragile: bool | None = None

    @field_validator("image_url")
    @classmethod
    def validate_image_url(cls, value: str | None) -> str | None:
        return _validate_image_url(value)

    @field_validator("package_size")
    @classmethod
    def normalize_package_size(cls, value: str | None) -> str | None:
        return _normalize_package_size_field(value)


class VendorProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    image_url: str | None = Field(default=None, max_length=500)

    @field_validator("image_url")
    @classmethod
    def validate_image_url(cls, value: str | None) -> str | None:
        return _validate_image_url(value)


class OrderStatusUpdate(BaseModel):
    status: OrderStatus
    note: str | None = None


class ProductAvailabilityUpdate(BaseModel):
    is_available: bool


class ProductInventoryUpdate(BaseModel):
    stock_quantity: int | None = Field(default=None, ge=0)


class VendorOrderItemOut(BaseModel):
    product_id: uuid.UUID
    product_name: str
    quantity: int
    unit_price_pesewas: int
    line_total_pesewas: int

    model_config = {"from_attributes": True}


class VendorOrderOut(BaseModel):
    id: uuid.UUID
    status: OrderStatus
    payment_method: PaymentMethod = PaymentMethod.CASH
    subtotal_pesewas: int
    delivery_fee_pesewas: int
    service_fee_pesewas: int
    total_pesewas: int
    delivery_address: str
    delivery_notes: str | None = None
    delivery_latitude: float | None = None
    delivery_longitude: float | None = None
    items: list[VendorOrderItemOut]
    created_at: datetime | None = None

    model_config = {"from_attributes": True}


class VendorEarningsOut(BaseModel):
    delivered_orders: int
    gross_sales_pesewas: int
    commission_pesewas: int
    net_earnings_pesewas: int
    settled_pesewas: int
    pending_pesewas: int