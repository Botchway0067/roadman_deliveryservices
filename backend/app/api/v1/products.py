from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.enums import VendorCategory
from app.models.product import Product
from app.models.vendor import Vendor
from app.schemas.product import ProductOut

router = APIRouter(prefix="/products", tags=["products"])


def _product_query():
    return (
        select(
            Product.id,
            Product.vendor_id,
            Vendor.name.label("vendor_name"),
            Vendor.category.label("vendor_category"),
            Product.name,
            Product.slug,
            Product.description,
            Product.category,
            Product.price_pesewas,
            Product.image_url,
            Product.is_available,
        )
        .join(Vendor, Product.vendor_id == Vendor.id)
        .where(
            Product.is_active.is_(True),
            Product.is_available.is_(True),
            or_(Product.stock_quantity.is_(None), Product.stock_quantity > 0),
            Vendor.is_active.is_(True),
            Vendor.is_verified.is_(True),
        )
    )


@router.get("", response_model=list[ProductOut])
def list_products(
    db: Annotated[Session, Depends(get_db)],
    vendor_id: uuid.UUID | None = Query(default=None),
    vendor_category: VendorCategory | None = Query(default=None),
    q: str | None = Query(default=None),
    limit: int = Query(default=50, le=200),
) -> list[dict]:
    stmt = _product_query()
    if vendor_id:
        stmt = stmt.where(Product.vendor_id == vendor_id)
    if vendor_category:
        stmt = stmt.where(Vendor.category == vendor_category.value)
    if q:
        query = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Product.name.ilike(query),
                Product.description.ilike(query),
                Product.category.ilike(query),
                Vendor.name.ilike(query),
            )
        )
    stmt = stmt.order_by(Product.created_at.desc(), Product.id).limit(limit)
    return [dict(row) for row in db.execute(stmt).mappings().all()]


@router.get("/{product_id}", response_model=ProductOut)
def get_product(
    product_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
) -> dict:
    row = db.execute(
        _product_query().where(Product.id == product_id)
    ).mappings().first()
    if not row:
        raise HTTPException(status_code=404, detail="Product not found")
    return dict(row)
