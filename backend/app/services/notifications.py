from __future__ import annotations

import html
import logging
import re
import threading
import uuid
from dataclasses import dataclass

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.enums import PaymentMethod
from app.models.order import Order
from app.models.user import User
from app.models.vendor import Vendor

logger = logging.getLogger(__name__)

RESEND_URL = "https://api.resend.com/emails"
HUBTEL_SMS_URL = "https://sms.hubtel.com/v1/messages/send"
HTTP_TIMEOUT = 10.0


@dataclass
class Notification:
    audience: str
    email: str
    phone: str | None
    subject: str
    body: str
    sms: str


def normalize_phone(number: str | None) -> str | None:
    if not number:
        return None
    digits = re.sub(r"\D", "", number)
    if digits.startswith("00"):
        digits = digits[2:]
    if digits.startswith("233"):
        return digits if len(digits) == 12 else None
    if digits.startswith("0") and len(digits) == 10:
        return f"233{digits[1:]}"
    if len(digits) == 9:
        return f"233{digits}"
    return None


def send_email(*, to: str, subject: str, html_body: str) -> bool:
    if not to:
        return False
    if not settings.email_notifications_enabled:
        logger.debug("Email skipped (RESEND_API_KEY not set): %s", subject)
        return False
    try:
        response = httpx.post(
            RESEND_URL,
            headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
            json={"from": settings.RESEND_FROM_EMAIL, "to": [to], "subject": subject, "html": html_body},
            timeout=HTTP_TIMEOUT,
        )
        if response.status_code >= 400:
            logger.error("Resend rejected email to %s: %s %s", to, response.status_code, response.text[:300])
            return False
        return True
    except httpx.HTTPError:
        logger.exception("Resend request failed for %s", to)
        return False


def send_sms(*, to: str | None, content: str) -> bool:
    if not settings.sms_notifications_enabled:
        logger.debug("SMS skipped (Hubtel SMS keys not set): %s", content[:60])
        return False
    phone = normalize_phone(to)
    if not phone:
        logger.warning("SMS skipped: invalid phone number %r", to)
        return False
    try:
        response = httpx.post(
            HUBTEL_SMS_URL,
            auth=(settings.HUBTEL_SMS_CLIENT_ID, settings.HUBTEL_SMS_CLIENT_SECRET),
            json={"From": settings.HUBTEL_SMS_SENDER_ID, "To": phone, "Content": content[:320]},
            timeout=HTTP_TIMEOUT,
        )
        if response.status_code >= 400:
            logger.error("Hubtel SMS rejected to %s: %s %s", phone, response.status_code, response.text[:300])
            return False
        return True
    except httpx.HTTPError:
        logger.exception("Hubtel SMS request failed for %s", phone)
        return False


def _email_layout(title: str, lines: list[str], cta_url: str | None = None) -> str:
    body = "".join(f"<p style='margin:0 0 12px;color:#1f2937'>{html.escape(line)}</p>" for line in lines)
    cta = (
        f"<p style='margin:20px 0 0'><a href='{html.escape(cta_url)}' "
        "style='background:#0f9d58;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none'>"
        "View order</a></p>"
        if cta_url
        else ""
    )
    return (
        "<div style='font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px'>"
        "<p style='font-size:18px;font-weight:700;color:#0f9d58;margin:0 0 16px'>RoadMan Delivery</p>"
        f"<h1 style='font-size:20px;margin:0 0 16px;color:#111827'>{html.escape(title)}</h1>"
        f"{body}{cta}"
        "<p style='margin:24px 0 0;font-size:12px;color:#6b7280'>Accra, Ghana</p>"
        "</div>"
    )


def _amount(pesewas: int) -> str:
    return f"GHS {pesewas / 100:,.2f}"


def _order_ref(order: Order) -> str:
    return order.id.hex[:8].upper()


def _short_address(address: str | None) -> str:
    if not address:
        return "the pickup point"
    return address if len(address) <= 80 else f"{address[:77]}..."


def _order_notifications(order: Order, rider: User | None, event: str) -> list[Notification]:
    customer = order.customer
    vendor = order.vendor
    vendor_owner = vendor.owner if vendor else None

    ref = _order_ref(order)
    total = _amount(order.total_pesewas)
    vendor_name = vendor.name if vendor else "the vendor"
    customer_name = customer.full_name if customer else "A customer"

    def for_customer(title: str, body: str) -> list[Notification]:
        return [
            Notification(
                audience="customer",
                email=customer.email,
                phone=customer.phone,
                subject=f"RoadMan order {ref} — {title}",
                body=body,
                sms=f"RoadMan: {body}",
            )
        ] if customer else []

    def for_vendor(title: str, body: str) -> list[Notification]:
        return [
            Notification(
                audience="vendor",
                email=vendor_owner.email,
                phone=vendor_owner.phone,
                subject=f"RoadMan order {ref} — {title}",
                body=body,
                sms=f"RoadMan vendor: {body}",
            )
        ] if vendor_owner else []

    if event == "placed":
        pay_note = (
            f"Pay {total} in cash when it arrives."
            if order.payment_method == PaymentMethod.CASH
            else f"Complete the {total} payment to start fulfilment."
        )
        return for_customer(
            "Order received", f"Order {ref} from {vendor_name} was received. {pay_note}"
        ) + for_vendor(
            "New order", f"{customer_name} placed order {ref} for {total}. Accept it in your vendor dashboard."
        )
    if event == "paid":
        return for_customer(
            "Payment confirmed",
            f"Payment of {total} for order {ref} is confirmed. We are notifying {vendor_name}.",
        ) + for_vendor("Paid order", f"Order {ref} for {total} is paid and ready to accept.")
    if event == "accepted":
        return for_customer(
            "Order accepted", f"{vendor_name} accepted order {ref} and will start preparing it."
        )
    if event == "preparing":
        return for_customer("Order in progress", f"{vendor_name} is preparing order {ref}.")
    if event == "ready":
        return for_customer(
            "Order ready", f"Order {ref} is ready for pickup. We are matching a delivery partner now."
        )
    if event == "cancelled":
        return for_customer(
            "Order cancelled", f"Order {ref} was cancelled. Any reserved stock has been released."
        )
    if event == "rider_assigned":
        out = for_customer(
            "Partner assigned",
            f"A delivery partner is collecting order {ref} from {vendor_name}.",
        )
        if rider:
            out.append(
                Notification(
                    audience="rider",
                    email=rider.email,
                    phone=rider.phone,
                    subject=f"RoadMan job {ref}",
                    body=(
                        f"Order {ref} is assigned to you. Pickup at "
                        f"{order.pickup_address or 'the vendor location'}."
                    ),
                    sms=(
                        f"RoadMan job: order {ref}. Pickup at {_short_address(order.pickup_address)}. "
                        "Open the rider app for details."
                    ),
                )
            )
        return out
    if event == "picked_up":
        return for_customer(
            "On the way", f"Your partner picked up order {ref} and is on the way."
        )
    if event == "delivered":
        return for_customer("Delivered", f"Order {ref} was delivered. Thanks for using RoadMan.")
    return []


def notify_order_event(order_id: uuid.UUID, event: str) -> None:
    if not (settings.email_notifications_enabled or settings.sms_notifications_enabled):
        return
    db: Session = SessionLocal()
    try:
        order = db.scalar(
            select(Order)
            .where(Order.id == order_id)
            .options(selectinload(Order.customer), selectinload(Order.vendor).selectinload(Vendor.owner))
        )
        if not order:
            logger.warning("Notification skipped: order %s not found", order_id)
            return
        rider = db.get(User, order.rider_id) if order.rider_id else None
        order_url = f"{settings.PUBLIC_WEB_URL.rstrip('/')}/orders/{order.id}"
        for note in _order_notifications(order, rider, event):
            if note.email:
                send_email(
                    to=note.email,
                    subject=note.subject,
                    html_body=_email_layout(note.subject, [note.body], order_url if note.audience == "customer" else None),
                )
            if note.phone:
                send_sms(to=note.phone, content=note.sms)
    except Exception:
        logger.exception("Order notification failed for %s (%s)", order_id, event)
    finally:
        db.close()


def notify_order_event_async(order_id: uuid.UUID, event: str) -> None:
    threading.Thread(target=notify_order_event, args=(order_id, event), daemon=True).start()
