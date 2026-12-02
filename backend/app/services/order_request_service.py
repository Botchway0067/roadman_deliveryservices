from __future__ import annotations

import uuid
from datetime import timedelta, timezone

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.models.base import utcnow
from app.models.delivery import DeliveryQuote
from app.models.enums import DeliveryPriority, OrderRequestStatus, RequestOfferStatus
from app.models.order_request import OrderRequest, VendorRequestOffer
from app.models.product import Product
from app.models.vendor import Vendor
from app.schemas.order import OrderCreate, OrderItemIn
from app.schemas.order_request import (
    OrderRequestConfirm,
    OrderRequestCreate,
    VendorRequestAccept,
    VendorRequestDecline,
)
from app.schemas.delivery import DeliveryQuoteCreate
from app.services import delivery_pricing_service, order_service


class RequestStateError(ValueError):
    pass


class RoutingUnavailableError(ValueError):
    pass


def _close_open_offers(db: Session, *, request_id: uuid.UUID) -> None:
    offers = db.scalars(
        select(VendorRequestOffer)
        .where(
            VendorRequestOffer.request_id == request_id,
            VendorRequestOffer.status == RequestOfferStatus.OFFERED,
        )
        .with_for_update()
    ).all()
    for offer in offers:
        offer.status = RequestOfferStatus.CLOSED
        offer.responded_at = utcnow()


def _expire_if_needed(db: Session, *, request: OrderRequest) -> bool:
    if request.status != OrderRequestStatus.OPEN:
        return False
    expires_at = request.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at > utcnow():
        return False
    request.status = OrderRequestStatus.EXPIRED
    _close_open_offers(db, request_id=request.id)
    return True


def create_request(
    db: Session,
    *,
    customer_id: uuid.UUID,
    payload: OrderRequestCreate,
) -> OrderRequest:
    initial_quote = db.get(DeliveryQuote, payload.quote_id)
    if not initial_quote or initial_quote.customer_id != customer_id:
        raise ValueError("Delivery quote not found")
    binding = delivery_pricing_service.bind_quote(
        db,
        customer_id=customer_id,
        payload=OrderCreate(
            vendor_id=initial_quote.vendor_id,
            quote_id=payload.quote_id,
            items=[OrderItemIn(product_id=payload.product_id, quantity=payload.quantity)],
            delivery_address=payload.delivery_address,
            delivery_notes=payload.delivery_notes,
            delivery_latitude=payload.delivery_latitude,
            delivery_longitude=payload.delivery_longitude,
            building_name=payload.building_name,
            building_reference=payload.building_reference,
            compound_name=payload.compound_name,
            unit_number=payload.unit_number,
            floor=payload.floor,
            entrance=payload.entrance,
            destination_landmark=payload.destination_landmark,
            location_confirmed=payload.location_confirmed,
        ),
    )
    quote = binding.quote
    row = db.execute(
        select(Product, Vendor.category)
        .join(Vendor, Product.vendor_id == Vendor.id)
        .where(
            Product.id == payload.product_id,
            Product.is_active.is_(True),
            Product.is_available.is_(True),
            or_(Product.stock_quantity.is_(None), Product.stock_quantity > 0),
            Vendor.is_active.is_(True),
        )
    ).first()
    if not row:
        raise ValueError("This listing is not available for broadcast")

    product, category = row
    if product.vendor_id != quote.vendor_id:
        raise ValueError("The quote must include the requested listing")
    vendors = db.scalars(
        select(Vendor)
        .where(Vendor.category == category, Vendor.is_active.is_(True))
        .order_by(Vendor.created_at, Vendor.id)
    ).all()
    if not vendors:
        raise RoutingUnavailableError("No active vendors are available in this category yet")

    request = OrderRequest(
        customer_id=customer_id,
        source_product_id=product.id,
        vendor_category=category,
        item_name=product.name,
        quantity=payload.quantity,
        delivery_address=payload.delivery_address,
        delivery_notes=payload.delivery_notes,
        delivery_latitude=payload.delivery_latitude,
        delivery_longitude=payload.delivery_longitude,
        building_name=payload.building_name,
        building_reference=payload.building_reference,
        compound_name=payload.compound_name,
        unit_number=payload.unit_number,
        floor=payload.floor,
        entrance=payload.entrance,
        destination_landmark=payload.destination_landmark,
        location_confirmed_at=utcnow() if payload.location_confirmed else None,
        quote_id=quote.id,
        delivery_mode=quote.mode,
        delivery_priority=quote.priority,
        status=OrderRequestStatus.OPEN,
        expires_at=utcnow() + timedelta(minutes=settings.ORDER_REQUEST_EXPIRY_MINUTES),
    )
    db.add(request)
    db.flush()
    for vendor in vendors:
        db.add(
            VendorRequestOffer(
                request_id=request.id,
                vendor_id=vendor.id,
                status=RequestOfferStatus.OFFERED,
            )
        )
    db.commit()
    db.refresh(request)
    return request


def list_customer_requests(
    db: Session,
    *,
    customer_id: uuid.UUID,
) -> list[OrderRequest]:
    requests = list(
        db.scalars(
            select(OrderRequest)
            .where(OrderRequest.customer_id == customer_id)
            .options(selectinload(OrderRequest.offers))
            .order_by(OrderRequest.created_at.desc(), OrderRequest.id.desc())
        ).all()
    )
    changed = False
    for request in requests:
        changed = _expire_if_needed(db, request=request) or changed
    if changed:
        db.commit()
    return requests


def get_customer_request(
    db: Session,
    *,
    request_id: uuid.UUID,
    customer_id: uuid.UUID,
) -> OrderRequest:
    request = db.scalar(
        select(OrderRequest)
        .where(OrderRequest.id == request_id, OrderRequest.customer_id == customer_id)
        .options(selectinload(OrderRequest.offers))
        .with_for_update()
    )
    if not request:
        raise RequestStateError("Request not found")
    if _expire_if_needed(db, request=request):
        db.commit()
        db.refresh(request)
    return request


def cancel_customer_request(
    db: Session,
    *,
    request_id: uuid.UUID,
    customer_id: uuid.UUID,
) -> OrderRequest:
    request = db.scalar(
        select(OrderRequest)
        .where(OrderRequest.id == request_id, OrderRequest.customer_id == customer_id)
        .options(selectinload(OrderRequest.offers))
        .with_for_update()
    )
    if not request:
        raise RequestStateError("Request not found")
    if _expire_if_needed(db, request=request):
        db.commit()
        raise RequestStateError("This request has expired")
    if request.status not in (OrderRequestStatus.OPEN, OrderRequestStatus.AWAITING_CONFIRMATION):
        raise RequestStateError("Only an open or unconfirmed request can be cancelled")
    request.status = OrderRequestStatus.CANCELLED
    _close_open_offers(db, request_id=request.id)
    db.commit()
    db.refresh(request)
    return request


def list_vendor_offers(
    db: Session,
    *,
    vendor_id: uuid.UUID,
) -> list[VendorRequestOffer]:
    offers = list(
        db.scalars(
            select(VendorRequestOffer)
            .join(OrderRequest, VendorRequestOffer.request_id == OrderRequest.id)
            .where(
                VendorRequestOffer.vendor_id == vendor_id,
                VendorRequestOffer.status == RequestOfferStatus.OFFERED,
                OrderRequest.status == OrderRequestStatus.OPEN,
                OrderRequest.expires_at > utcnow(),
            )
            .options(
                selectinload(VendorRequestOffer.request).selectinload(OrderRequest.offers),
                selectinload(VendorRequestOffer.vendor),
            )
            .order_by(OrderRequest.created_at, OrderRequest.id)
        ).all()
    )
    return offers


def accept_vendor_offer(
    db: Session,
    *,
    vendor_id: uuid.UUID,
    offer_id: uuid.UUID,
    payload: VendorRequestAccept,
) -> VendorRequestOffer:
    try:
        offer = db.get(VendorRequestOffer, offer_id)
        if not offer or offer.vendor_id != vendor_id:
            raise RequestStateError("Request offer not found")

        request = db.scalar(
            select(OrderRequest).where(OrderRequest.id == offer.request_id).with_for_update()
        )
        if not request:
            raise RequestStateError("Request not found")
        if _expire_if_needed(db, request=request):
            db.commit()
            raise RequestStateError("This request has expired")
        if request.status != OrderRequestStatus.OPEN:
            raise RequestStateError("This request is no longer open")

        offer = db.scalar(
            select(VendorRequestOffer)
            .where(VendorRequestOffer.id == offer_id)
            .with_for_update()
        )
        if not offer or offer.status != RequestOfferStatus.OFFERED:
            raise RequestStateError("This request has already been handled")

        vendor = db.scalar(
            select(Vendor).where(Vendor.id == vendor_id).with_for_update()
        )
        if not vendor or not vendor.is_active:
            raise RequestStateError("Vendor is not active")
        if vendor.category != request.vendor_category:
            raise RequestStateError("This request belongs to a different vendor category")

        product = db.scalar(
            select(Product)
            .where(Product.id == payload.product_id, Product.vendor_id == vendor_id)
            .with_for_update()
        )
        if (
            not product
            or not product.is_active
            or not product.is_available
            or product.stock_quantity is not None
            and product.stock_quantity < request.quantity
        ):
            raise ValueError("The selected product is unavailable or has insufficient stock")

        options = delivery_pricing_service.create_quote_options(
            db,
            customer_id=request.customer_id,
            payload=DeliveryQuoteCreate(
                vendor_id=vendor_id,
                items=[OrderItemIn(product_id=product.id, quantity=request.quantity)],
                delivery_address=request.delivery_address,
                delivery_notes=request.delivery_notes,
                delivery_latitude=request.delivery_latitude,
                delivery_longitude=request.delivery_longitude,
                building_name=request.building_name,
                building_reference=request.building_reference,
                compound_name=request.compound_name,
                unit_number=request.unit_number,
                floor=request.floor,
                entrance=request.entrance,
                destination_landmark=request.destination_landmark,
                location_confirmed=request.location_confirmed_at is not None,
                priority=request.delivery_priority or DeliveryPriority.STANDARD,
            ),
            commit=False,
        )
        selected_option = next(
            (option for option in options.options if option.mode == request.delivery_mode),
            None,
        )
        if not selected_option:
            raise RequestStateError("The selected delivery mode is no longer available for this vendor")
        offer.status = RequestOfferStatus.ACCEPTED
        offer.responded_at = utcnow()
        offer.response_note = payload.note
        offer.quote_id = selected_option.quote_id
        request.status = OrderRequestStatus.AWAITING_CONFIRMATION
        db.flush()
        _close_open_offers(db, request_id=request.id)
        db.commit()
        db.refresh(offer)
        return offer
    except Exception:
        db.rollback()
        raise


def confirm_customer_request(
    db: Session,
    *,
    request_id: uuid.UUID,
    customer_id: uuid.UUID,
    payload: OrderRequestConfirm,
) -> OrderRequest:
    try:
        request = db.scalar(
            select(OrderRequest).where(OrderRequest.id == request_id).with_for_update()
        )
        if not request or request.customer_id != customer_id:
            raise RequestStateError("Request not found")
        if request.status != OrderRequestStatus.AWAITING_CONFIRMATION:
            raise RequestStateError("This request is not awaiting confirmation")
        offer = db.scalar(
            select(VendorRequestOffer)
            .where(
                VendorRequestOffer.id == payload.offer_id,
                VendorRequestOffer.request_id == request.id,
                VendorRequestOffer.status == RequestOfferStatus.ACCEPTED,
            )
            .with_for_update()
        )
        if not offer or not offer.quote_id:
            raise RequestStateError("Accepted offer not found")
        quote = db.get(DeliveryQuote, offer.quote_id)
        if not quote:
            raise RequestStateError("Final delivery quote is missing")
        order = order_service.create_order(
            db,
            customer_id=customer_id,
            payload=OrderCreate(
                vendor_id=offer.vendor_id,
                quote_id=quote.id,
                items=[OrderItemIn(product_id=quote.request_snapshot["items"][0]["product_id"], quantity=request.quantity)],
                delivery_address=request.delivery_address,
                delivery_notes=request.delivery_notes,
                delivery_latitude=request.delivery_latitude,
                delivery_longitude=request.delivery_longitude,
                building_name=request.building_name,
                building_reference=request.building_reference,
                compound_name=request.compound_name,
                unit_number=request.unit_number,
                floor=request.floor,
                entrance=request.entrance,
                destination_landmark=request.destination_landmark,
                location_confirmed=request.location_confirmed_at is not None,
            ),
            commit=False,
        )
        request.status = OrderRequestStatus.ACCEPTED
        request.order_id = order.id
        db.commit()
        db.refresh(request)
        return request
    except Exception:
        db.rollback()
        raise


def decline_vendor_offer(
    db: Session,
    *,
    vendor_id: uuid.UUID,
    offer_id: uuid.UUID,
    payload: VendorRequestDecline,
) -> VendorRequestOffer:
    try:
        offer = db.get(VendorRequestOffer, offer_id)
        if not offer or offer.vendor_id != vendor_id:
            raise RequestStateError("Request offer not found")
        request = db.scalar(
            select(OrderRequest).where(OrderRequest.id == offer.request_id).with_for_update()
        )
        if not request:
            raise RequestStateError("Request not found")
        if _expire_if_needed(db, request=request):
            db.commit()
            raise RequestStateError("This request has expired")
        if request.status != OrderRequestStatus.OPEN:
            raise RequestStateError("This request is no longer open")

        offer = db.scalar(
            select(VendorRequestOffer)
            .where(VendorRequestOffer.id == offer_id)
            .with_for_update()
        )
        if not offer or offer.status != RequestOfferStatus.OFFERED:
            raise RequestStateError("This request has already been handled")
        offer.status = RequestOfferStatus.DECLINED
        offer.responded_at = utcnow()
        offer.response_note = payload.note
        db.commit()
        db.refresh(offer)
        return offer
    except Exception:
        db.rollback()
        raise
