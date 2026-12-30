from __future__ import annotations

import re
import unicodedata
import uuid
from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.deps import require_roles
from app.db.session import get_db
from app.models.base import utcnow
from app.models.enums import LedgerAccountType, OrderStatus, PaymentMethod, UserRole
from app.models.ledger import LedgerEntry
from app.models.order import Order, OrderStatusHistory
from app.models.product import Product
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.vendor import (
    OrderStatusUpdate,
    ProductAvailabilityUpdate,
    ProductFulfillmentUpdate,
    ProductInventoryUpdate,
    VendorEarningsOut,
    VendorOrderOut,
    VendorProductCreate,
    VendorProductImageOut,
    VendorProductOut,
    VendorProductUpdate,
    VendorProfileOut,
    VendorProfileUpdate,
    VendorPickupUpdate,
)
from app.services import dispatch_service, media_service, notifications, order_service

router = APIRouter(prefix="/vendor", tags=["vendor"])

VENDOR_ONLY = Depends(require_roles(UserRole.VENDOR))


def _get_my_vendor(db: Session, user: User) -> Vendor:
    vendor = db.scalar(
        select(Vendor).where(Vendor.owner_id == user.id, Vendor.is_active.is_(True))
    )
    if not vendor:
        raise HTTPException(status_code=404, detail="Active vendor profile not found")
    return vendor


def _validate_product_image_url(db: Session, vendor: Vendor, raw: str | None) -> None:
    if not raw or not raw.startswith(media_service.PRODUCT_MEDIA_URL_PREFIX):
        return
    if not media_service.is_vendor_product_image_url(raw, vendor.id):
        raise HTTPException(status_code=400, detail="Use the image uploader to add listing photos")
    path = media_service.managed_product_image_file(raw, vendor.id)
    if path is None or not path.is_file():
        raise HTTPException(status_code=400, detail="Uploaded image not found. Upload it again.")


def _unique_product_slug(db: Session, name: str) -> str:
    normalized = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", "-", normalized).strip("-")[:120] or "item"
    slug = base
    suffix = 2
    while db.scalar(select(Product.id).where(Product.slug == slug)):
        suffix_text = f"-{suffix}"
        slug = f"{base[:120 - len(suffix_text)]}{suffix_text}"
        suffix += 1
    return slug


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


@router.patch("/profile", response_model=VendorProfileOut)
def update_vendor_profile(
    payload: VendorProfileUpdate,
    background: BackgroundTasks,
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> Vendor:
    vendor = _get_my_vendor(db, current_user)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(vendor, field, value)
    first_submission = current_user.application_submitted_at is None
    if first_submission:
        current_user.application_submitted_at = utcnow()
    db.commit()
    db.refresh(vendor)
    if first_submission:
        background.add_task(
            notifications.send_vendor_application_submitted,
            to=current_user.email,
            full_name=current_user.full_name,
            business_name=vendor.name,
        )
    return vendor


@router.get("/earnings", response_model=VendorEarningsOut)
def get_vendor_earnings(
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> VendorEarningsOut:
    vendor = _get_my_vendor(db, current_user)
    delivered = (OrderStatus.DELIVERED, OrderStatus.COMPLETED)
    rows = db.execute(
        select(Order.id, Order.subtotal_pesewas).where(
            Order.vendor_id == vendor.id,
            Order.status.in_(delivered),
        )
    ).all()
    gross_sales = sum(row.subtotal_pesewas for row in rows)
    rate = Decimal(vendor.commission_rate or Decimal("0.1500"))
    commission = sum(
        int((Decimal(row.subtotal_pesewas) * rate).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
        for row in rows
    )
    net = gross_sales - commission

    settled_row = db.execute(
        select(LedgerEntry.amount_pesewas)
        .join(Order, LedgerEntry.order_id == Order.id)
        .where(
            Order.vendor_id == vendor.id,
            LedgerEntry.account == LedgerAccountType.VENDOR_PAYABLE,
        )
    ).all()
    settled = -sum(row.amount_pesewas for row in settled_row)
    return VendorEarningsOut(
        delivered_orders=len(rows),
        gross_sales_pesewas=gross_sales,
        commission_pesewas=commission,
        net_earnings_pesewas=net,
        settled_pesewas=settled,
        pending_pesewas=max(net - settled, 0),
    )


@router.get("/products", response_model=list[VendorProductOut])
def list_vendor_products(
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list[Product]:
    vendor = _get_my_vendor(db, current_user)
    stmt = (
        select(Product)
        .where(Product.vendor_id == vendor.id, Product.is_active.is_(True))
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
    background: BackgroundTasks,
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

    if (
        payload.status == OrderStatus.ACCEPTED
        and order.status == OrderStatus.PLACED
        and order.payment_method != PaymentMethod.CASH
    ):
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="Waiting for online payment confirmation before this order can be accepted",
        )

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
    event = {
        OrderStatus.ACCEPTED: "accepted",
        OrderStatus.PREPARING: "preparing",
        OrderStatus.READY: "ready",
        OrderStatus.CANCELLED: "cancelled",
    }.get(payload.status)
    if event:
        background.add_task(notifications.notify_order_event, order.id, event)
    return order


@router.post("/products/images", response_model=VendorProductImageOut, status_code=status.HTTP_201_CREATED)
async def upload_vendor_product_image(
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
    image: Annotated[UploadFile, File()],
) -> VendorProductImageOut:
    vendor = _get_my_vendor(db, current_user)
    try:
        saved = await media_service.save_product_image(
            db, vendor_id=vendor.id, upload=image
        )
    except media_service.MediaError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    return VendorProductImageOut(
        url=saved.url,
        width=saved.width,
        height=saved.height,
        size_bytes=saved.size_bytes,
    )


@router.post("/products", response_model=VendorProductOut, status_code=status.HTTP_201_CREATED)
def create_vendor_product(
    payload: VendorProductCreate,
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> Product:
    vendor = _get_my_vendor(db, current_user)
    _validate_product_image_url(db, vendor, payload.image_url)
    product = Product(
        vendor_id=vendor.id,
        name=payload.name,
        slug=_unique_product_slug(db, payload.name),
        description=payload.description,
        category=payload.category,
        price_pesewas=payload.price_pesewas,
        image_url=payload.image_url,
        is_available=payload.is_available,
        stock_quantity=payload.stock_quantity,
        weight_kg=payload.weight_kg,
        package_size=payload.package_size,
        is_fragile=payload.is_fragile,
    )
    db.add(product)
    db.commit()
    db.refresh(product)
    return product


@router.patch("/products/{product_id}", response_model=VendorProductOut)
def update_vendor_product(
    product_id: uuid.UUID,
    payload: VendorProductUpdate,
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> Product:
    vendor = _get_my_vendor(db, current_user)
    product = db.scalar(
        select(Product)
        .where(Product.id == product_id, Product.vendor_id == vendor.id)
        .with_for_update()
    )
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    changes = payload.model_dump(exclude_unset=True)
    if "image_url" in changes and changes["image_url"] != product.image_url:
        _validate_product_image_url(db, vendor, changes["image_url"])
    previous_image_url = product.image_url
    if "name" in changes and changes["name"] != product.name:
        product.slug = _unique_product_slug(db, changes["name"])
    for field, value in changes.items():
        setattr(product, field, value)
    db.commit()
    db.refresh(product)
    if previous_image_url and previous_image_url != product.image_url:
        media_service.delete_product_image(
            db, vendor_id=vendor.id, url=previous_image_url, exclude_product_id=product.id
        )
    return product


@router.delete("/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_vendor_product(
    product_id: uuid.UUID,
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    vendor = _get_my_vendor(db, current_user)
    product = db.scalar(
        select(Product).where(Product.id == product_id, Product.vendor_id == vendor.id)
    )
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    product.is_active = False
    product.is_available = False
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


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