from __future__ import annotations

import uuid
from decimal import Decimal

from sqlalchemy.orm import Session

from app.models.enums import LedgerAccountType
from app.models.ledger import LedgerEntry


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
    """
    Post all ledger entries for a completed order.
    Must be called inside a database transaction.
    """
    entries = [
        (LedgerAccountType.CUSTOMER_PAYMENT, total_pesewas, "Customer payment received"),
        (LedgerAccountType.VENDOR_PAYABLE, -vendor_share_pesewas, "Vendor payable"),
        (LedgerAccountType.RIDER_PAYABLE, -rider_share_pesewas, "Rider payable"),
        (LedgerAccountType.PLATFORM_COMMISSION, commission_pesewas, "Vendor commission"),
        (LedgerAccountType.PLATFORM_DELIVERY, delivery_margin_pesewas, "Delivery margin"),
        (LedgerAccountType.PLATFORM_SERVICE, service_fee_pesewas, "Service fee"),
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
    commission = int(round(subtotal_pesewas * float(vendor_commission_rate)))
    vendor_share = subtotal_pesewas - commission
    rider_share = int(round(delivery_fee_pesewas * float(rider_share_of_delivery)))
    delivery_margin = delivery_fee_pesewas - rider_share
    return {
        "commission_pesewas": commission,
        "vendor_share_pesewas": vendor_share,
        "rider_share_pesewas": rider_share,
        "delivery_margin_pesewas": delivery_margin,
        "service_fee_pesewas": service_fee_pesewas,
    }