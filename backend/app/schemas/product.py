import uuid

from pydantic import BaseModel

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