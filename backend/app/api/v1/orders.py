import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.base import utcnow
from app.models.enums import OrderStatus, UserRole
from app.models.order import Order, OrderStatusHistory
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.order import OrderCreate, OrderOut
from app.services import dispatch_service, email_verification_service, notifications, order_service

router = APIRouter(prefix="/orders", tags=["orders"])


CUSTOMER_ONLY = Depends(require_roles(UserRole.CUSTOMER))


@router.post("", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: OrderCreate,
    background: BackgroundTasks,
    current_user: Annotated[User, CUSTOMER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> Order:
    try:
        email_verification_service.require_contact_verification(current_user)
        order = order_service.create_order(db, customer_id=current_user.id, payload=payload)
    except email_verification_service.EmailVerificationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    background.add_task(notifications.notify_order_event, order.id, "placed")
    return order


@router.post("/{order_id}/cancel", response_model=OrderOut)
def cancel_my_order(
    order_id: uuid.UUID,
    current_user: Annotated[User, CUSTOMER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> Order:
    try:
        order = db.scalar(
            select(Order)
            .where(Order.id == order_id, Order.customer_id == current_user.id)
            .options(selectinload(Order.items))
            .with_for_update()
        )
        if not order:
            raise HTTPException(status_code=404, detail="Order not found")
        if order.status not in (OrderStatus.PLACED, OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY) or order.rider_id:
            raise HTTPException(status_code=409, detail="This order can no longer be cancelled")
        order_service.release_order_stock(db, order=order)
        dispatch_service.cancel_dispatch(db, order=order)
        order.status = OrderStatus.CANCELLED
        db.add(OrderStatusHistory(
            order_id=order.id,
            status=OrderStatus.CANCELLED,
            note="Customer cancelled order",
            actor_id=current_user.id,
        ))
        db.commit()
        db.refresh(order)
        return order
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise


@router.get("/{order_id}", response_model=OrderOut)
def get_order(
    order_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> Order:
    stmt = (
        select(Order)
        .where(Order.id == order_id)
        .options(selectinload(Order.items))
    )
    order = db.scalar(stmt)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if current_user.role == UserRole.CUSTOMER:
        allowed = order.customer_id == current_user.id
    elif current_user.role == UserRole.RIDER:
        allowed = order.rider_id == current_user.id
    elif current_user.role == UserRole.VENDOR:
        allowed = db.scalar(
            select(Vendor.id).where(
                Vendor.id == order.vendor_id,
                Vendor.owner_id == current_user.id,
            )
        ) is not None
    else:
        allowed = current_user.role == UserRole.ADMIN

    if not allowed:
        raise HTTPException(status_code=403, detail="Not allowed")
    return order


@router.get("", response_model=list[OrderOut])
def list_my_orders(
    current_user: Annotated[User, CUSTOMER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list[Order]:
    stmt = (
        select(Order)
        .where(Order.customer_id == current_user.id)
        .options(selectinload(Order.items))
        .order_by(Order.created_at.desc())
    )
    return list(db.scalars(stmt).all())