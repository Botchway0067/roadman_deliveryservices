from __future__ import annotations

import uuid
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.enums import LedgerAccountType
from app.models.ledger import LedgerEntry
from app.models.order import Order
from app.models.vendor import Vendor


def _round_pesewas(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def post_order_ledger(
    db: Session,
    *,
    order_id: uuid.UUID,
    total_pesewas: int,
    vendor_share_pesewas: int,
    rider_share_pesewas: int,
    commission_pesewas: int,
    delivery_margin_pesewas: int,
    service_fee_pesewas: int,
    processor_fee_pesewas: int = 0,
) -> None:
    """Post balanced double-entry rows for a delivered order.

    Positive amounts are money received; negative amounts are allocations
    owed to a party or recognised as platform revenue. Every order's rows
    sum to zero (or to -processor_fee when a processor fee is recorded,
    which is itself an allocation of the gross amount).
    """
    entries = [
        (LedgerAccountType.CUSTOMER_PAYMENT, total_pesewas, "Cash received from customer"),
        (LedgerAccountType.VENDOR_PAYABLE, -vendor_share_pesewas, "Vendor payable"),
        (LedgerAccountType.RIDER_PAYABLE, -rider_share_pesewas, "Rider payable"),
        (LedgerAccountType.PLATFORM_COMMISSION, -commission_pesewas, "Vendor commission"),
        (LedgerAccountType.PLATFORM_DELIVERY, -delivery_margin_pesewas, "Delivery margin"),
        (LedgerAccountType.PLATFORM_SERVICE, -service_fee_pesewas, "Service fee"),
    ]
    if processor_fee_pesewas:
        entries.append((LedgerAccountType.PROCESSOR_FEE, -processor_fee_pesewas, "Processor fee"))

    for account, amount, description in entries:
        db.add(
            LedgerEntry(
                order_id=order_id,
                account=account,
                amount_pesewas=amount,
                description=description,
            )
        )


def calculate_split(
    *,
    subtotal_pesewas: int,
    delivery_fee_pesewas: int,
    service_fee_pesewas: int,
    vendor_commission_rate: Decimal,
    rider_share_of_delivery: Decimal = Decimal("0.8000"),
) -> dict[str, int]:
    commission = _round_pesewas(Decimal(subtotal_pesewas) * Decimal(vendor_commission_rate))
    vendor_share = subtotal_pesewas - commission
    rider_share = _round_pesewas(Decimal(delivery_fee_pesewas) * Decimal(rider_share_of_delivery))
    delivery_margin = delivery_fee_pesewas - rider_share
    return {
        "commission_pesewas": commission,
        "vendor_share_pesewas": vendor_share,
        "rider_share_pesewas": rider_share,
        "delivery_margin_pesewas": delivery_margin,
        "service_fee_pesewas": service_fee_pesewas,
    }


def is_order_settled(db: Session, *, order_id: uuid.UUID) -> bool:
    return db.scalar(select(LedgerEntry.id).where(LedgerEntry.order_id == order_id).limit(1)) is not None


def settle_order(db: Session, *, order: Order) -> bool:
    """Post the order's ledger once. Returns False when already settled."""
    if is_order_settled(db, order_id=order.id):
        return False
    vendor = db.get(Vendor, order.vendor_id)
    if not vendor:
        raise ValueError("Vendor missing")

    split = calculate_split(
        subtotal_pesewas=order.subtotal_pesewas,
        delivery_fee_pesewas=order.delivery_fee_pesewas,
        service_fee_pesewas=order.service_fee_pesewas,
        vendor_commission_rate=vendor.commission_rate or Decimal("0.1500"),
    )
    if order.partner_compensation_pesewas is not None:
        rider_share = order.partner_compensation_pesewas
        split["rider_share_pesewas"] = rider_share
        split["delivery_margin_pesewas"] = order.delivery_fee_pesewas - rider_share

    post_order_ledger(
        db,
        order_id=order.id,
        total_pesewas=order.total_pesewas,
        **split,
    )
    return True
