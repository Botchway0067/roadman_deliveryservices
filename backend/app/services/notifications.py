from __future__ import annotations

import html
import logging
import re
import smtplib
import threading
import uuid
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.enums import PaymentMethod, UserRole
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


def _smtp_sender() -> str:
    return settings.SMTP_FROM_EMAIL.strip() or settings.SMTP_USERNAME.strip()


def _send_email_smtp(*, to: str, subject: str, html_body: str) -> bool:
    message = EmailMessage()
    message["From"] = formataddr((settings.SMTP_FROM_NAME, _smtp_sender()))
    message["To"] = to
    message["Subject"] = subject
    message.set_content("This email contains HTML. Open it in a client that supports HTML.")
    message.add_alternative(html_body, subtype="html")
    try:
        if settings.SMTP_USE_SSL:
            with smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=HTTP_TIMEOUT) as server:
                server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
                server.send_message(message)
        else:
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=HTTP_TIMEOUT) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
                server.send_message(message)
        return True
    except (smtplib.SMTPException, OSError):
        logger.exception("SMTP send failed for %s", to)
        return False


def send_email(*, to: str, subject: str, html_body: str) -> bool:
    if not to:
        return False
    if settings.smtp_enabled:
        return _send_email_smtp(to=to, subject=subject, html_body=html_body)
    if not settings.RESEND_API_KEY.strip():
        logger.debug("Email skipped (no SMTP or RESEND_API_KEY configured): %s", subject)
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


def _email_layout(
    title: str,
    lines: list[str],
    cta_url: str | None = None,
    cta_label: str = "View order",
) -> str:
    web = settings.PUBLIC_WEB_URL.rstrip("/")
    logo_url = f"{web}/icon-192.png"
    body = "".join(f"<p style='margin:0 0 12px;color:#1f2937'>{html.escape(line)}</p>" for line in lines)
    cta = (
        f"<p style='margin:20px 0 0'><a href='{html.escape(cta_url)}' "
        "style='display:inline-block;background:#0b6b4f;color:#ffffff;padding:11px 20px;"
        "border-radius:0;text-decoration:none;font-weight:700'>"
        f"{html.escape(cta_label)}</a></p>"
        if cta_url
        else ""
    )
    return (
        "<div style='background:#f4f4f1;padding:24px 12px'>"
        "<div style='font-family:Arial,sans-serif;max-width:560px;margin:0 auto;background:#ffffff;"
        "border:1px solid #e4e4de;padding:28px'>"
        f"<div style='margin:0 0 22px'><img src='{html.escape(logo_url)}' width='44' height='44' "
        "alt='RoadMan Delivery' style='display:block;border:0'/></div>"
        f"<h1 style='font-size:20px;margin:0 0 16px;color:#111827'>{html.escape(title)}</h1>"
        f"{body}{cta}"
        "<p style='margin:28px 0 0;padding-top:14px;border-top:1px solid #e4e4de;"
        "font-size:12px;color:#6b7280;line-height:1.6'>RoadMan Delivery · Accra, Ghana<br/>"
        f"<a href='{html.escape(web)}' style='color:#0b6b4f;text-decoration:none'>"
        f"{html.escape(web.replace('https://', '').replace('http://', ''))}</a></p>"
        "</div></div>"
    )


@dataclass
class AccountEmail:
    subject: str
    title: str
    lines: list[str]
    cta_url: str
    cta_label: str


def _first_name(full_name: str) -> str:
    name = (full_name or "").strip()
    return name.split(" ")[0] if name else "there"


def _account_email(user: User, vendor: Vendor | None, event: str) -> AccountEmail | None:
    web = settings.PUBLIC_WEB_URL.rstrip("/")
    name = _first_name(user.full_name)
    if event == "welcome" and user.role == UserRole.CUSTOMER:
        return AccountEmail(
            subject="Welcome to RoadMan Delivery",
            title=f"Welcome, {name}",
            lines=[
                "Your RoadMan account is ready. Browse food, pharmacy, household goods and auto care from vendors on your road, and a rider nearby brings it to your door.",
                "Orders are paid cash on delivery, and a one-time PIN confirms the handover when your order arrives.",
                "Reply to this email if you need anything — it reaches the team directly.",
            ],
            cta_url=f"{web}/order",
            cta_label="Browse the marketplace",
        )
    if event == "verification_pending" and user.role == UserRole.VENDOR:
        return AccountEmail(
            subject="We're reviewing your RoadMan vendor account",
            title="Your vendor application is in",
            lines=[
                f"Thanks for signing up, {name}. Our team is checking your account now.",
                "Next step: upload your business registration, category licence and a photo of your premises from the verification section of your vendor dashboard.",
                "Once those documents are approved you will receive a confirmation email, and your store can start receiving orders.",
            ],
            cta_url=f"{web}/vendor",
            cta_label="Upload your documents",
        )
    if event == "verification_pending" and user.role == UserRole.RIDER:
        return AccountEmail(
            subject="We're reviewing your RoadMan rider application",
            title="Almost there — one more step",
            lines=[
                f"Thanks for joining, {name}. Our team is checking your application now.",
                "Next step: upload your Ghana Card (front and back) and a selfie holding the card from the verification section of your rider dashboard. If you will use a motorbike or car, add your licence, vehicle registration and insurance.",
                "Once those documents are approved you will receive a confirmation email and can go online to take nearby deliveries.",
            ],
            cta_url=f"{web}/rider",
            cta_label="Upload your documents",
        )
    if event == "verified" and user.role == UserRole.VENDOR:
        store = vendor.name if vendor else "Your store"
        return AccountEmail(
            subject="You're verified — start receiving orders",
            title="All documents approved",
            lines=[
                f"{store} is verified on RoadMan. Customers can now order from you.",
                "Keep your listings and stock up to date, and accept or decline incoming orders promptly from your dashboard.",
                "Commission terms and payouts are shown in your vendor dashboard.",
            ],
            cta_url=f"{web}/vendor",
            cta_label="Open your dashboard",
        )
    if event == "verified" and user.role == UserRole.RIDER:
        return AccountEmail(
            subject="You're verified — you can start delivering",
            title="You're cleared to ride",
            lines=[
                f"All your documents were approved, {name}. You can now go online and accept deliveries near you.",
                "Keep your saved location fresh while you are on the road, and finish an active delivery before accepting the next one.",
                "Cash orders are paid to you at the door — the customer's PIN confirms the handover.",
            ],
            cta_url=f"{web}/rider",
            cta_label="Open the rider dashboard",
        )
    return None


def _notify_account_event(user_id: uuid.UUID, event: str) -> None:
    db: Session = SessionLocal()
    try:
        user = db.get(User, user_id)
        if not user:
            logger.warning("Account notification skipped: user %s not found", user_id)
            return
        vendor = db.scalar(select(Vendor).where(Vendor.owner_id == user.id))
        content = _account_email(user, vendor, event)
        if not content:
            return
        send_email(
            to=user.email,
            subject=content.subject,
            html_body=_email_layout(content.title, content.lines, content.cta_url, content.cta_label),
        )
    except Exception:
        logger.exception("Account notification failed for %s (%s)", user_id, event)
    finally:
        db.close()


def notify_account_event_async(user_id: uuid.UUID, event: str) -> None:
    if not settings.email_notifications_enabled:
        return
    threading.Thread(target=_notify_account_event, args=(user_id, event), daemon=True).start()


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
