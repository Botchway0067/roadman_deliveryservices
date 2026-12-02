import uuid
from datetime import datetime

from pydantic import BaseModel, Field

from app.models.enums import DeliveryMode, DeliveryPriority, OrderRequestStatus, RequestOfferStatus, VendorCategory
from app.schemas.delivery import DeliveryQuoteOut
from app.schemas.order import DeliveryLocation, StructuredDestination


class OrderRequestCreate(DeliveryLocation, StructuredDestination):
    product_id: uuid.UUID
    quote_id: uuid.UUID
    quantity: int = Field(default=1, gt=0, le=50)
    delivery_address: str = Field(min_length=5, max_length=500)
    delivery_notes: str | None = Field(default=None, max_length=1000)


class OrderRequestOut(BaseModel):
    id: uuid.UUID
    source_product_id: uuid.UUID | None
    vendor_category: VendorCategory
    item_name: str
    quantity: int
    delivery_address: str
    delivery_notes: str | None
    delivery_latitude: float | None
    delivery_longitude: float | None
    status: OrderRequestStatus
    offer_count: int
    order_id: uuid.UUID | None
    delivery_mode: DeliveryMode | None = None
    delivery_priority: DeliveryPriority | None = None
    accepted_offer_id: uuid.UUID | None = None
    accepted_vendor_name: str | None = None
    final_quote: DeliveryQuoteOut | None = None
    expires_at: datetime
    created_at: datetime

    model_config = {"from_attributes": True}


class VendorRequestOfferOut(BaseModel):
    id: uuid.UUID
    request_id: uuid.UUID
    status: RequestOfferStatus
    vendor_name: str
    quote_id: uuid.UUID | None = None
    request: OrderRequestOut
    created_at: datetime

    model_config = {"from_attributes": True}


class VendorRequestAccept(BaseModel):
    product_id: uuid.UUID
    note: str | None = Field(default=None, max_length=255)


class VendorRequestDecline(BaseModel):
    note: str | None = Field(default=None, max_length=255)


class OrderRequestConfirm(BaseModel):
    offer_id: uuid.UUID
