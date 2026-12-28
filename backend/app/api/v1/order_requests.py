from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import require_roles
from app.db.session import get_db
from app.models.enums import UserRole
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.order_request import (
    OrderRequestCreate,
    OrderRequestConfirm,
    OrderRequestOut,
    VendorRequestAccept,
    VendorRequestDecline,
    VendorRequestOfferOut,
)
from app.services import email_verification_service, order_request_service

router = APIRouter(tags=["order requests"])
CUSTOMER_ONLY = Depends(require_roles(UserRole.CUSTOMER))
VENDOR_ONLY = Depends(require_roles(UserRole.VENDOR))


@router.post(
    "/order-requests",
    response_model=OrderRequestOut,
    status_code=status.HTTP_201_CREATED,
)
def create_order_request(
    payload: OrderRequestCreate,
    current_user: Annotated[User, CUSTOMER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> object:
    try:
        email_verification_service.require_contact_verification(current_user)
        return order_request_service.create_request(
            db, customer_id=current_user.id, payload=payload
        )
    except email_verification_service.EmailVerificationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except order_request_service.RoutingUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/order-requests", response_model=list[OrderRequestOut])
def list_my_order_requests(
    current_user: Annotated[User, CUSTOMER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list:
    return order_request_service.list_customer_requests(db, customer_id=current_user.id)


@router.get("/order-requests/{request_id}", response_model=OrderRequestOut)
def get_my_order_request(
    request_id: uuid.UUID,
    current_user: Annotated[User, CUSTOMER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> object:
    try:
        return order_request_service.get_customer_request(
            db, request_id=request_id, customer_id=current_user.id
        )
    except order_request_service.RequestStateError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/order-requests/{request_id}/cancel", response_model=OrderRequestOut)
def cancel_my_order_request(
    request_id: uuid.UUID,
    current_user: Annotated[User, CUSTOMER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> object:
    try:
        return order_request_service.cancel_customer_request(
            db, request_id=request_id, customer_id=current_user.id
        )
    except order_request_service.RequestStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc


@router.post("/order-requests/{request_id}/confirm", response_model=OrderRequestOut)
def confirm_my_order_request(
    request_id: uuid.UUID,
    payload: OrderRequestConfirm,
    current_user: Annotated[User, CUSTOMER_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> object:
    try:
        email_verification_service.require_contact_verification(current_user)
        return order_request_service.confirm_customer_request(
            db,
            request_id=request_id,
            customer_id=current_user.id,
            payload=payload,
        )
    except email_verification_service.EmailVerificationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    except order_request_service.RequestStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/vendor/requests", response_model=list[VendorRequestOfferOut])
def list_vendor_request_offers(
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> list:
    vendor = db.scalar(
        select(Vendor).where(Vendor.owner_id == current_user.id, Vendor.is_active.is_(True))
    )
    if not vendor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vendor not found")
    return order_request_service.list_vendor_offers(db, vendor_id=vendor.id)


@router.post(
    "/vendor/requests/{offer_id}/accept",
    response_model=VendorRequestOfferOut,
)
def accept_vendor_request_offer(
    offer_id: uuid.UUID,
    payload: VendorRequestAccept,
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> object:
    vendor = db.scalar(
        select(Vendor).where(Vendor.owner_id == current_user.id, Vendor.is_active.is_(True))
    )
    if not vendor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vendor not found")
    try:
        return order_request_service.accept_vendor_offer(
            db, vendor_id=vendor.id, offer_id=offer_id, payload=payload
        )
    except order_request_service.RequestStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post(
    "/vendor/requests/{offer_id}/decline",
    response_model=VendorRequestOfferOut,
)
def decline_vendor_request_offer(
    offer_id: uuid.UUID,
    payload: VendorRequestDecline,
    current_user: Annotated[User, VENDOR_ONLY],
    db: Annotated[Session, Depends(get_db)],
) -> object:
    vendor = db.scalar(
        select(Vendor).where(Vendor.owner_id == current_user.id, Vendor.is_active.is_(True))
    )
    if not vendor:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Vendor not found")
    try:
        return order_request_service.decline_vendor_offer(
            db, vendor_id=vendor.id, offer_id=offer_id, payload=payload
        )
    except order_request_service.RequestStateError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
