import uuid
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, Field, model_validator

from app.models.enums import OrderStatus, VendorCategory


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