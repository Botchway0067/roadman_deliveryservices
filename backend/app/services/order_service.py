from __future__ import annotations

import uuid
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.base import utcnow
from app.models.enums import OrderStatus
from app.models.order import Order, OrderItem, OrderStatusHistory
from app.models.product import Product
from app.models.vendor import Vendor
from app.schemas.order import OrderCreate
from app.services import delivery_pricing_service, ledger_service


def create_order(
    db: Session,
    *,
    customer_id: uuid.UUID,
    payload: OrderCreate,
    commit: bool = True,
) -> Order:
    binding = delivery_pricing_service.bind_quote(db, customer_id=customer_id, payload=payload)
    quote = binding.quote
    snapshot = quote.request_snapshot
    vendor = db.scalar(
        select(Vendor).where(Vendor.id == payload.vendor_id).with_for_update()
    )
    if not vendor or not vendor.is_active:
        raise ValueError("Vendor not available")

    product_ids = [item.product_id for item in payload.items]
    if len(product_ids) != len(set(product_ids)):
        raise ValueError("A product can only appear once per order")

    products = {
        product.id: product
        for product in db.scalars(
            select(Product)
            .where(Product.id.in_(product_ids))
            .order_by(Product.id)
            .with_for_update()
        ).all()
    }

    pickup = snapshot["pickup"]
    order = Order(
        customer_id=customer_id,
        vendor_id=payload.vendor_id,
        quote_id=quote.id,
        delivery_mode=quote.mode,
        delivery_priority=quote.priority,
        status=OrderStatus.PLACED,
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
        pickup_address=pickup["address"],
        pickup_latitude=pickup["latitude"],
        pickup_longitude=pickup["longitude"],
        pickup_landmark=pickup["landmark"],
        pickup_instructions=pickup["instructions"],
        pickup_building_reference=pickup["building_reference"],
        total_weight_kg=sum(
            item["weight_kg"] * item["quantity"] for item in snapshot["items"]
            if item["weight_kg"] is not None
        ) if all(item["weight_kg"] is not None for item in snapshot["items"]) else None,
        package_sizes=sorted({item["package_size"] for item in snapshot["items"]}),
        is_fragile=any(item["is_fragile"] for item in snapshot["items"]),
        pricing_rule_version=quote.config_version,
        policy_version=quote.policy_version,
        partner_compensation_pesewas=quote.partner_compensation_pesewas,
        platform_delivery_margin_pesewas=quote.platform_delivery_margin_pesewas,
        estimated_pickup_minutes=quote.pickup_eta_minutes,
        estimated_delivery_minutes=quote.delivery_eta_minutes,
    )
    db.add(order)
    db.flush()

    subtotal = 0
    for item in payload.items:
        product = products.get(item.product_id)
        if (
            not product
            or product.vendor_id != vendor.id
            or not product.is_available
            or not product.is_active
        ):
            raise ValueError(f"Product {item.product_id} is not available from this vendor")
        if product.stock_quantity is not None and product.stock_quantity < item.quantity:
            raise ValueError(f"Not enough stock for {product.name}")

        line_total = product.price_pesewas * item.quantity
        quoted_item = next(value for value in snapshot["items"] if value["product_id"] == str(product.id))
        if quoted_item["unit_price_pesewas"] != product.price_pesewas:
            raise ValueError(f"The price for {product.name} changed; refresh checkout")
        subtotal += line_total
        if product.stock_quantity is not None:
            product.stock_quantity -= item.quantity
        db.add(
            OrderItem(
                order_id=order.id,
                product_id=product.id,
                product_name=product.name,
                quantity=item.quantity,
                unit_price_pesewas=product.price_pesewas,
                line_total_pesewas=line_total,
            )
        )

    order.subtotal_pesewas = subtotal
    order.delivery_fee_pesewas = quote.delivery_fee_pesewas
    order.service_fee_pesewas = quote.service_fee_pesewas
    order.total_pesewas = subtotal + quote.delivery_fee_pesewas + quote.service_fee_pesewas

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            status=OrderStatus.PLACED,
            note="Order created",
            actor_id=customer_id,
        )
    )
    if commit:
        db.commit()
        db.refresh(order)
    else:
        db.flush()
    return order


def release_order_stock(db: Session, *, order: Order) -> None:
    product_ids = [item.product_id for item in order.items]
    if not product_ids:
        return
    products = db.scalars(
        select(Product)
        .where(Product.id.in_(product_ids))
        .order_by(Product.id)
        .with_for_update()
    ).all()
    quantities: dict[uuid.UUID, int] = {}
    for item in order.items:
        quantities[item.product_id] = quantities.get(item.product_id, 0) + item.quantity
    for product in products:
        if product.stock_quantity is not None:
            product.stock_quantity += quantities[product.id]


def mark_paid_and_settle(db: Session, *, order_id: uuid.UUID) -> Order:
    """
    Call this ONLY after payment has been independently verified
    with the payment provider (webhook signature + lookup).
    """
    order = db.get(Order, order_id)
    if not order:
        raise ValueError("Order not found")
    if order.status not in (OrderStatus.PLACED, OrderStatus.PAYMENT_FAILED):
        raise ValueError(f"Order cannot be paid from status {order.status}")

    vendor = db.get(Vendor, order.vendor_id)
    if not vendor:
        raise ValueError("Vendor missing")

    split = ledger_service.calculate_split(
        subtotal_pesewas=order.subtotal_pesewas,
        delivery_fee_pesewas=order.delivery_fee_pesewas,
        service_fee_pesewas=order.service_fee_pesewas,
        vendor_commission_rate=vendor.commission_rate or Decimal("0.15"),
    )
    if order.partner_compensation_pesewas is not None:
        split["rider_share_pesewas"] = order.partner_compensation_pesewas
        split["delivery_margin_pesewas"] = order.delivery_fee_pesewas - order.partner_compensation_pesewas

    ledger_service.post_order_ledger(
        db,
        order_id=order.id,
        total_pesewas=order.total_pesewas,
        **split,
    )

    order.status = OrderStatus.PAID
    db.add(OrderStatusHistory(order_id=order.id, status=OrderStatus.PAID, note="Payment verified"))
    db.commit()
    db.refresh(order)
    return order
