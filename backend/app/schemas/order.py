import uuid
from datetime import datetime

from pydantic import BaseModel, Field, model_validator

from app.models.enums import DeliveryMode, DeliveryPriority, DispatchStatus, PaymentMethod


class DeliveryLocation(BaseModel):
    delivery_latitude: float | None = Field(default=None, ge=-90, le=90)
    delivery_longitude: float | None = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def validate_coordinate_pair(self) -> "DeliveryLocation":
        if (self.delivery_latitude is None) != (self.delivery_longitude is None):
            raise ValueError("Delivery latitude and longitude must be provided together")
        return self


class OrderItemIn(BaseModel):
    product_id: uuid.UUID
    quantity: int = Field(gt=0, le=50)


class StructuredDestination(BaseModel):
    building_name: str | None = Field(default=None, max_length=160)
    building_reference: str | None = Field(default=None, max_length=80)
    compound_name: str | None = Field(default=None, max_length=160)
    unit_number: str | None = Field(default=None, max_length=40)
    floor: str | None = Field(default=None, max_length=40)
    entrance: str | None = Field(default=None, max_length=120)
    destination_landmark: str | None = Field(default=None, max_length=255)
    location_confirmed: bool = False


class OrderCreate(DeliveryLocation, StructuredDestination):
    vendor_id: uuid.UUID
    quote_id: uuid.UUID
    items: list[OrderItemIn] = Field(min_length=1, max_length=50)
    delivery_address: str = Field(min_length=5, max_length=500)
    delivery_notes: str | None = Field(default=None, max_length=1000)
    payment_method: PaymentMethod = PaymentMethod.CASH


class OrderItemOut(BaseModel):
    product_id: uuid.UUID
    product_name: str
    quantity: int
    unit_price_pesewas: int
    line_total_pesewas: int

    model_config = {"from_attributes": True}


class OrderOut(BaseModel):
    id: uuid.UUID
    vendor_id: uuid.UUID
    status: str
    payment_method: PaymentMethod = PaymentMethod.CASH
    subtotal_pesewas: int
    delivery_fee_pesewas: int
    service_fee_pesewas: int
    total_pesewas: int
    delivery_address: str
    delivery_notes: str | None = None
    delivery_latitude: float | None = None
    delivery_longitude: float | None = None
    delivery_mode: DeliveryMode | None = None
    delivery_priority: DeliveryPriority | None = None
    dispatch_status: DispatchStatus = DispatchStatus.NOT_STARTED
    partner_compensation_pesewas: int | None = None
    estimated_pickup_minutes: int | None = None
    estimated_delivery_minutes: int | None = None
    pickup_address: str | None = None
    pickup_landmark: str | None = None
    building_name: str | None = None
    building_reference: str | None = None
    compound_name: str | None = None
    unit_number: str | None = None
    floor: str | None = None
    entrance: str | None = None
    destination_landmark: str | None = None
    items: list[OrderItemOut]
    created_at: datetime | None = None

    model_config = {"from_attributes": True}
