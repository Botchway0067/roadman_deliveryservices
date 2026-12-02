from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.deps import require_roles
from app.db.session import get_db
from app.models.enums import OrderStatus, UserRole
from app.models.order import Order, OrderStatusHistory
from app.models.product import Product
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.vendor import (
    OrderStatusUpdate,
    ProductAvailabilityUpdate,
    ProductFulfillmentUpdate,
    ProductInventoryUpdate,
    VendorOrderOut,
    VendorProductOut,
    VendorProfileOut,
    VendorPickupUpdate,
)
from app.services import dispatch_service, order_service

router = APIRouter(prefix="/vendor", tags=["vendor"])

VENDOR_ONLY = Depends(require_roles(UserRole.VENDOR))


def _get_my_vendor(db: Session, user: User) -> Vendor:
    vendor = db.scalar(
        select(Vendor).where(Vendor.owner_id == user.id, Vendor.is_active.is_(True))
    )
    if not vendor:
        raise HTTPException(status_code=404, detail="Active vendor profile not found")
    return vendor


@router.get("/profile", response_model=VendorProfileOut)
def get_vendor_profile(
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> Vendor:
    return _get_my_vendor(db, current_user)


@router.patch("/profile/pickup", response_model=VendorProfileOut)
def update_vendor_pickup(
    payload: VendorPickupUpdate,
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> Vendor:
    vendor = _get_my_vendor(db, current_user)
    for field, value in payload.model_dump().items():
        setattr(vendor, field, value)
    db.commit()
    db.refresh(vendor)
    return vendor


@router.get("/products", response_model=list[VendorProductOut])
def list_vendor_products(
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list[Product]:
    vendor = _get_my_vendor(db, current_user)
    stmt = (
        select(Product)
        .where(Product.vendor_id == vendor.id)
        .order_by(Product.created_at.desc(), Product.id)
    )
    return list(db.scalars(stmt).all())


@router.get("/orders", response_model=list[VendorOrderOut])
def list_vendor_orders(
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list[Order]:
    vendor = _get_my_vendor(db, current_user)
    stmt = (
        select(Order)
        .where(Order.vendor_id == vendor.id)
        .options(selectinload(Order.items))
        .order_by(Order.created_at.desc(), Order.id)
    )
    return list(db.scalars(stmt).all())


@router.patch("/orders/{order_id}/status", response_model=VendorOrderOut)
def update_order_status(
    order_id: uuid.UUID,
    payload: OrderStatusUpdate,
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> Order:
    vendor = _get_my_vendor(db, current_user)
    order = db.scalar(
        select(Order)
        .where(Order.id == order_id, Order.vendor_id == vendor.id)
        .options(selectinload(Order.items))
        .with_for_update()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    # Simple allowed transitions
    allowed: dict[OrderStatus, set[OrderStatus]] = {
        OrderStatus.PLACED: {OrderStatus.ACCEPTED, OrderStatus.CANCELLED},
        OrderStatus.PAID: {OrderStatus.ACCEPTED, OrderStatus.CANCELLED},
        OrderStatus.ACCEPTED: {OrderStatus.PREPARING, OrderStatus.CANCELLED},
        OrderStatus.PREPARING: {OrderStatus.READY, OrderStatus.CANCELLED},
        OrderStatus.READY: set(),  # rider handles the rest
    }
    if payload.status not in allowed.get(order.status, set()):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot move from {order.status.value} to {payload.status.value}",
        )

    if payload.status == OrderStatus.CANCELLED:
        order_service.release_order_stock(db, order=order)
        dispatch_service.cancel_dispatch(db, order=order)
    order.status = payload.status
    db.flush()
    if payload.status == OrderStatus.READY and order.quote_id:
        dispatch_service.start_dispatch(db, order_id=order.id, commit=False)
    db.add(
        OrderStatusHistory(
            order_id=order.id,
            status=payload.status,
            note=payload.note or f"Vendor marked {payload.status.value}",
            actor_id=current_user.id,
        )
    )
    db.commit()
    db.refresh(order)
    return order


@router.patch("/products/{product_id}/availability")
def update_product_availability(
    product_id: uuid.UUID,
    payload: ProductAvailabilityUpdate,
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> dict[str, str | bool]:
    vendor = _get_my_vendor(db, current_user)
    product = db.scalar(
        select(Product).where(
            Product.id == product_id,
            Product.vendor_id == vendor.id,
        )
    )
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    product.is_available = payload.is_available
    db.commit()
    return {"id": str(product.id), "is_available": product.is_available}


@router.patch("/products/{product_id}/fulfillment", response_model=VendorProductOut)
def update_product_fulfillment(
    product_id: uuid.UUID,
    payload: ProductFulfillmentUpdate,
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> Product:
    vendor = _get_my_vendor(db, current_user)
    product = db.scalar(
        select(Product).where(Product.id == product_id, Product.vendor_id == vendor.id)
    )
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    for field, value in payload.model_dump().items():
        setattr(product, field, value)
    db.commit()
    db.refresh(product)
    return product


@router.patch("/products/{product_id}/inventory")
def update_product_inventory(
    product_id: uuid.UUID,
    payload: ProductInventoryUpdate,
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> dict[str, str | int | None]:
    vendor = _get_my_vendor(db, current_user)
    product = db.scalar(
        select(Product)
        .where(Product.id == product_id, Product.vendor_id == vendor.id)
        .with_for_update()
    )
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    product.stock_quantity = payload.stock_quantity
    db.commit()
    return {"id": str(product.id), "stock_quantity": product.stock_quantity}