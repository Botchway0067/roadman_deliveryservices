import uuid

from pydantic import BaseModel, field_validator

from app.core.image_urls import normalize_image_url
from app.models.enums import VendorCategory


class ProductOut(BaseModel):
    id: uuid.UUID
    vendor_id: uuid.UUID
    vendor_name: str
    vendor_category: VendorCategory
    name: str
    slug: str
    description: str | None
    category: str | None
    price_pesewas: int
    image_url: str | None
    is_available: bool

    model_config = {"from_attributes": True}

    @field_validator("image_url")
    @classmethod
    def normalize(cls, value: str | None) -> str | None:
        return normalize_image_url(value)
