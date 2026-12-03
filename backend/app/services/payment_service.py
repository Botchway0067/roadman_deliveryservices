from __future__ import annotations

import json
import time
import uuid

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.enums import OrderStatus, PaymentMethod, PaymentStatus
from app.models.order import Order
from app.models.payment import Payment, PaymentEvent
from app.services import order_service

HUBTEL_CHECKOUT_URL = "https://payproxyapi.hubtel.com/items/initiate"
HUBTEL_STATUS_URL = "https://api-txnstatus.hubtel.com/transactions/{account}/status"
HTTP_TIMEOUT = 20.0


class PaymentError(Exception):
    def __init__(self, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.retryable = retryable


def _hubtel_auth() -> tuple[str, str]:
    return settings.HUBTEL_PAYMENTS_API_ID, settings.HUBTEL_PAYMENTS_API_KEY


def _json_snippet(payload: object) -> str:
    return json.dumps(payload, default=str)[:4000]


def start_hubtel_checkout(
    db: Session, *, order: Order, callback_base_url: str
) -> tuple[str, Payment]:
    if not settings.hubtel_payments_enabled:
        raise PaymentError("Online payments are not configured yet")
    if order.payment_method == PaymentMethod.CASH:
        raise PaymentError("Cash orders do not use an online checkout")
    if order.status != OrderStatus.PLACED:
        raise PaymentError(f"Order cannot be paid from status {order.status.value}")

    reference = f"rm-{order.id.hex[:10]}-{int(time.time())}"
    return_url = f"{settings.PUBLIC_WEB_URL.rstrip('/')}/orders/{order.id}"
    payload = {
        "totalAmount": round(order.total_pesewas / 100, 2),
        "description": f"RoadMan order {order.id.hex[:8].upper()}",
        "callbackUrl": f"{callback_base_url.rstrip('/')}/api/v1/payments/hubtel/callback",
        "returnUrl": return_url,
        "merchantAccountNumber": settings.HUBTEL_COLLECTION_ACCOUNT,
        "cancellationUrl": return_url,
        "clientReference": reference,
    }

    try:
        response = httpx.post(
            HUBTEL_CHECKOUT_URL, json=payload, auth=_hubtel_auth(), timeout=HTTP_TIMEOUT
        )
        data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise PaymentError("Could not reach the payment provider", retryable=True) from exc

    if response.status_code >= 400 or str(data.get("responseCode")) != "0000":
        raise PaymentError(
            f"Payment provider rejected the checkout: {data.get('status') or data.get('message') or response.status_code}"
        )

    checkout_url = (data.get("data") or {}).get("checkoutUrl")
    if not checkout_url:
        raise PaymentError("Payment provider did not return a checkout URL")

    pending = db.scalars(
        select(Payment).where(
            Payment.order_id == order.id, Payment.status == PaymentStatus.PENDING
        )
    ).all()
    for previous in pending:
        previous.status = PaymentStatus.FAILED

    payment = Payment(
        order_id=order.id,
        provider="hubtel",
        provider_reference=reference,
        amount_pesewas=order.total_pesewas,
        currency=settings.PAYMENT_CURRENCY,
        status=PaymentStatus.PENDING,
        raw_response=_json_snippet(data),
    )
    db.add(payment)
    db.commit()
    db.refresh(payment)
    return checkout_url, payment


def get_hubtel_status(client_reference: str) -> dict:
    if not settings.hubtel_payments_enabled:
        raise PaymentError("Online payments are not configured yet")
    try:
        response = httpx.get(
            HUBTEL_STATUS_URL.format(account=settings.HUBTEL_COLLECTION_ACCOUNT),
            params={"clientReference": client_reference},
            auth=_hubtel_auth(),
            timeout=HTTP_TIMEOUT,
        )
        data = response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise PaymentError("Could not verify the payment status", retryable=True) from exc

    if response.status_code >= 400 or str(data.get("responseCode")) != "0000":
        raise PaymentError("Payment status lookup failed", retryable=True)
    return data.get("data") or {}


def _mark_paid(db: Session, payment: Payment, status_data: dict, event_id: str) -> Order:
    paid_amount = float(status_data.get("amount") or 0)
    if abs(paid_amount - payment.amount_pesewas / 100) > 0.01:
        raise PaymentError(
            f"Amount mismatch: expected {payment.amount_pesewas / 100:.2f}, received {paid_amount:.2f}"
        )

    payment.status = PaymentStatus.SUCCESS
    payment.raw_response = _json_snippet(status_data)
    db.flush()

    existing_event = db.scalar(
        select(PaymentEvent).where(PaymentEvent.provider_event_id == event_id)
    )
    if not existing_event:
        db.add(
            PaymentEvent(
                payment_id=payment.id,
                provider_event_id=event_id,
                event_type="hubtel.checkout.paid",
                payload=_json_snippet(status_data),
            )
        )
        db.flush()

    return order_service.mark_paid_and_settle(db, order_id=payment.order_id)


def handle_hubtel_callback(db: Session, payload: dict) -> tuple[str, Order | None]:
    data = payload.get("Data") or payload.get("data") or {}
    reference = data.get("ClientReference") or payload.get("ClientReference")
    if not reference:
        return "ignored", None

    payment = db.scalar(select(Payment).where(Payment.provider_reference == reference))
    if not payment:
        return "ignored", None
    if payment.status == PaymentStatus.SUCCESS:
        return "already_paid", db.get(Order, payment.order_id)

    status_data = get_hubtel_status(reference)
    status = str(status_data.get("status", "")).lower()
    if status == "paid":
        event_id = str(
            status_data.get("transactionId")
            or data.get("CheckoutId")
            or reference
        )
        return "paid", _mark_paid(db, payment, status_data, event_id)

    if status in {"unpaid", "failed"}:
        payment.status = PaymentStatus.FAILED
        payment.raw_response = _json_snippet(status_data)
        db.commit()
        return "failed", None

    if status == "refunded":
        payment.status = PaymentStatus.REFUNDED
        db.commit()
        return "refunded", None

    return "pending", None
