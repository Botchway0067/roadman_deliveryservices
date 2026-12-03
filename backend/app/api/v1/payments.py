from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.enums import UserRole
from app.models.order import Order
from app.models.payment import Payment
from app.models.user import User
from app.schemas.payment import PaymentCheckoutOut, PaymentCheckoutRequest, PaymentOut
from app.services import notifications, payment_service

router = APIRouter(prefix="/payments", tags=["payments"])

CUSTOMER_ONLY = Depends(require_roles(UserRole.CUSTOMER))


@router.post("/checkout", response_model=PaymentCheckoutOut)
def create_checkout(
    payload: PaymentCheckoutRequest,
    request: Request,
    current_user: Annotated[User, CUSTOMER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> PaymentCheckoutOut:
    if not settings.hubtel_payments_enabled:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Online payments are not configured yet",
        )
    order = db.scalar(
        select(Order).where(
            Order.id == payload.order_id, Order.customer_id == current_user.id
        )
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    callback_base = settings.PAYMENT_CALLBACK_BASE_URL.strip() or str(request.base_url).rstrip("/")
    try:
        checkout_url, payment = payment_service.start_hubtel_checkout(
            db, order=order, callback_base_url=callback_base
        )
    except payment_service.PaymentError as exc:
        code = (
            status.HTTP_502_BAD_GATEWAY
            if exc.retryable
            else status.HTTP_400_BAD_REQUEST
        )
        raise HTTPException(status_code=code, detail=str(exc)) from exc

    return PaymentCheckoutOut(
        checkout_url=checkout_url,
        provider_reference=payment.provider_reference,
        status=payment.status,
    )


@router.post("/hubtel/callback")
def hubtel_callback(
    payload: dict,
    background: BackgroundTasks,
    db: Annotated[Session, Depends(get_db)],
) -> dict[str, str]:
    if not settings.hubtel_payments_enabled:
        raise HTTPException(status_code=503, detail="Online payments are not configured yet")
    try:
        outcome, order = payment_service.handle_hubtel_callback(db, payload)
    except payment_service.PaymentError as exc:
        # Returning an error lets Hubtel retry while the status check is unavailable.
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    if outcome == "paid" and order:
        background.add_task(notifications.notify_order_event, order.id, "paid")
    return {"status": outcome}


@router.get("/orders/{order_id}", response_model=PaymentOut)
def get_order_payment(
    order_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> Payment:
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if current_user.role != UserRole.ADMIN and order.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not allowed to view this payment")
    payment = db.scalars(
        select(Payment)
        .where(Payment.order_id == order_id)
        .order_by(Payment.created_at.desc())
    ).first()
    if not payment:
        raise HTTPException(status_code=404, detail="No payment found for this order")
    return payment
