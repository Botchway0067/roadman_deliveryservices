from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_roles
from app.db.session import get_db
from app.models.enums import UserRole
from app.models.order import Order
from app.models.user import User
from app.schemas.delivery import (
    DeliveryOptionsOut,
    DeliveryPinOut,
    DeliveryQuoteCreate,
    DeliveryQuoteOut,
    DeliveryTrackingOut,
)
from app.services import delivery_operation_service, delivery_pricing_service


router = APIRouter(prefix="/delivery", tags=["delivery"])
CUSTOMER_ONLY = Depends(require_roles(UserRole.CUSTOMER))


@router.post("/quotes", response_model=DeliveryOptionsOut)
def create_delivery_quotes(
    payload: DeliveryQuoteCreate,
    current_user: Annotated[User, CUSTOMER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> DeliveryOptionsOut:
    try:
        return delivery_pricing_service.create_quote_options(
            db,
            customer_id=current_user.id,
            payload=payload,
        )
    except delivery_pricing_service.QuoteError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get("/quotes/{quote_id}", response_model=DeliveryQuoteOut)
def get_delivery_quote(
    quote_id: uuid.UUID,
    current_user: Annotated[User, CUSTOMER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> DeliveryQuoteOut:
    try:
        quote = delivery_pricing_service.get_customer_quote(
            db,
            customer_id=current_user.id,
            quote_id=quote_id,
        )
        return delivery_pricing_service.quote_output(quote)
    except delivery_pricing_service.QuoteError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/orders/{order_id}/tracking", response_model=DeliveryTrackingOut)
def get_order_tracking(
    order_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> DeliveryTrackingOut:
    try:
        return delivery_operation_service.get_tracking(
            db,
            user=current_user,
            order_id=order_id,
        )
    except delivery_operation_service.DeliveryOperationError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/orders/{order_id}/pin", response_model=DeliveryPinOut)
def generate_order_delivery_pin(
    order_id: uuid.UUID,
    current_user: Annotated[User, CUSTOMER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> DeliveryPinOut:
    try:
        return delivery_operation_service.generate_delivery_pin(
            db,
            customer_id=current_user.id,
            order_id=order_id,
        )
    except delivery_operation_service.DeliveryOperationError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.get("/orders/{order_id}/proof")
def get_order_delivery_proof(
    order_id: uuid.UUID,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> FileResponse:
    order = db.get(Order, order_id)
    allowed = bool(order and (
        order.customer_id == current_user.id
        or order.rider_id == current_user.id
        or current_user.role == UserRole.ADMIN
    ))
    if not allowed:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if not order.delivery_proof_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery proof not found")
    try:
        path = delivery_operation_service.proof_path(order.delivery_proof_key)
    except delivery_operation_service.DeliveryOperationError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery proof not found") from exc
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery proof not found")
    media_types = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
    return FileResponse(path, media_type=media_types[path.suffix], filename=f"delivery-{order_id}{path.suffix}")
