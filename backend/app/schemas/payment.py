from __future__ import annotations

import uuid

from pydantic import BaseModel, ConfigDict

from app.models.enums import PaymentStatus


class PaymentCheckoutRequest(BaseModel):
    order_id: uuid.UUID


class PaymentCheckoutOut(BaseModel):
    checkout_url: str
    provider_reference: str
    status: PaymentStatus


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    order_id: uuid.UUID
    provider: str
    provider_reference: str
    amount_pesewas: int
    currency: str
    status: PaymentStatus
