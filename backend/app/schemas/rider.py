import uuid
from datetime import datetime

from pydantic import BaseModel, Field, model_validator


from app.models.enums import DeliveryMode, PaymentMethod
from app.schemas.delivery import PartnerModeOut


class RiderProfileOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    vehicle_type: str | None
    plate_number: str | None
    active_mode: DeliveryMode | None = None
    building_reference: str | None = None
    compound_name: str | None = None
    modes: list[PartnerModeOut] = []
    is_available: bool
    is_verified: bool
    latitude: float | None
    longitude: float | None
    location_updated_at: datetime | None

    model_config = {"from_attributes": True}


class RiderAvailabilityUpdate(BaseModel):
    is_available: bool


class RiderLocationUpdate(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)

    @model_validator(mode="after")
    def reject_null_island(self) -> "RiderLocationUpdate":
        if self.latitude == 0 and self.longitude == 0:
            raise ValueError("A real GPS location is required")
        return self


class RiderJobItemOut(BaseModel):
    product_name: str
    quantity: int


class RiderJobOut(BaseModel):
    id: uuid.UUID
    status: str
    vendor_name: str
    vendor_phone: str | None = None
    customer_name: str | None = None
    customer_phone: str | None = None
    payment_method: PaymentMethod = PaymentMethod.CASH
    pickup_address: str | None = None
    pickup_landmark: str | None = None
    pickup_instructions: str | None = None
    pickup_building_reference: str | None = None
    delivery_address: str
    delivery_notes: str | None
    delivery_latitude: float | None
    delivery_longitude: float | None
    building_name: str | None = None
    building_reference: str | None = None
    compound_name: str | None = None
    unit_number: str | None = None
    floor: str | None = None
    entrance: str | None = None
    destination_landmark: str | None = None
    distance_km: float | None
    total_pesewas: int
    delivery_fee_pesewas: int
    partner_compensation_pesewas: int | None = None
    delivery_proof_uploaded_at: datetime | None = None
    items: list[RiderJobItemOut]
    created_at: datetime

    model_config = {"from_attributes": True}


class RiderJobStatusUpdate(BaseModel):
    status: str

    @property
    def target_status(self):
        from app.models.enums import OrderStatus

        if self.status == "picked_up":
            return OrderStatus.PICKED_UP
        raise ValueError("Invalid rider job status; delivery completion requires PIN verification")


class RiderEarningsOut(BaseModel):
    today_pesewas: int
    last_days_pesewas: int
    total_pesewas: int
    delivered_today: int
    delivered_last_days: int
    delivered_total: int
    days: int
