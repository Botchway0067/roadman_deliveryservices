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
from app.models.device_token import DeviceToken
from app.models.enums import PaymentMethod
from app.models.order import Order
from app.models.user import User
from app.models.vendor import Vendor

logger = logging.getLogger(__name__)

RESEND_URL = "https://api.resend.com/emails"
HUBTEL_SMS_URL = "https://sms.hubtel.com/v1/messages/send"
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
EXPO_PUSH_CHUNK_SIZE = 100
HTTP_TIMEOUT = 10.0


@dataclass
class Notification:
    audience: str
    email: str
    phone: str | None
    subject: str
    body: str
    sms: str
    user_id: uuid.UUID | None = None
    push_title: str = ""
    push_body: str = ""


@dataclass
class PushMessage:
    token: str
    title: str
    body: str
    data: dict[str, str]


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


def send_push(messages: list[PushMessage]) -> list[str]:
    """Send push messages through Expo's free push service.

    Returns the device tokens Expo reported as no longer registered so the
    caller can deactivate them. Never raises for network/provider failures.
    """
    if not messages or not settings.push_notifications_enabled:
        return []
    headers = {"Accept": "application/json", "Content-Type": "application/json"}
    access_token = settings.EXPO_PUSH_ACCESS_TOKEN.strip()
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"

    invalid_tokens: list[str] = []
    for start in range(0, len(messages), EXPO_PUSH_CHUNK_SIZE):
        chunk = messages[start : start + EXPO_PUSH_CHUNK_SIZE]
        payload = [
            {
                "to": message.token,
                "title": message.title,
                "body": message.body,
                "data": message.data,
                "sound": "default",
                "priority": "high",
                "channelId": "orders",
            }
            for message in chunk
        ]
        try:
            response = httpx.post(
                EXPO_PUSH_URL,
                headers=headers,
                json=payload,
                timeout=HTTP_TIMEOUT,
            )
            if response.status_code >= 400:
                logger.error(
                    "Expo push rejected batch: %s %s", response.status_code, response.text[:300]
                )
                continue
            tickets = response.json().get("data")
        except (httpx.HTTPError, ValueError):
            logger.exception("Expo push request failed")
            continue
        if isinstance(tickets, dict):
            tickets = [tickets]
        if not isinstance(tickets, list):
            logger.warning("Expo push returned an unexpected response shape")
            continue
        for message, ticket in zip(chunk, tickets):
            if not isinstance(ticket, dict) or ticket.get("status") != "error":
                continue
            details = ticket.get("details") if isinstance(ticket.get("details"), dict) else {}
            error_code = details.get("error")
            logger.warning(
                "Expo push rejected a device (%s): %s",
                error_code or "unknown",
                str(ticket.get("message") or "")[:200],
            )
            if error_code == "DeviceNotRegistered":
                invalid_tokens.append(message.token)
    return invalid_tokens


def _email_layout(
    title: str,
    lines: list[str],
    cta_url: str | None = None,
    *,
    cta_label: str = "View order",
    preheader: str = "",
) -> str:
    return _fresh_email_layout(
        title,
        lines,
        preheader=preheader or lines[0] if lines else preheader,
        cta_url=cta_url,
        cta_label=cta_label,
    )


def _fresh_email_layout(
    title: str,
    paragraphs: list[str],
    *,
    preheader: str = "",
    details: list[tuple[str, str]] | None = None,
    cta_url: str | None = None,
    cta_label: str = "Open RoadMan",
    footer_note: str | None = None,
    accent: str = "#0E6B4F",
    badge: str | None = None,
) -> str:
    """Build a mobile-friendly RoadMan Fresh transactional email."""
    safe_title = html.escape(title)
    preheader_html = (
        f"<div style='display:none;font-size:1px;color:#F7F5EF;line-height:1px;"
        f"max-height:0;max-width:0;opacity:0;overflow:hidden'>{html.escape(preheader)}</div>"
        if preheader
        else ""
    )
    paragraphs_html = "".join(
        "<p style='margin:0 0 14px;font-size:15px;line-height:1.65;color:#24332D'>"
        f"{html.escape(paragraph)}</p>"
        for paragraph in paragraphs
    )
    badge_html = (
        f"<div style='display:inline-block;margin:0 0 14px;padding:5px 11px;border-radius:999px;"
        f"background:#E8F5EE;color:{html.escape(accent)};font-size:11px;font-weight:800;"
        f"letter-spacing:0.08em;text-transform:uppercase'>{html.escape(badge)}</div>"
        if badge
        else ""
    )
    details_html = ""
    if details:
        rows = []
        for label, value in details:
            rows.append(
                "<tr>"
                f"<td style='padding:9px 0;border-bottom:1px solid #E7E2D6;font-size:12px;"
                f"font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#6E7A73;"
                f"width:38%'>{html.escape(label)}</td>"
                f"<td style='padding:9px 0;border-bottom:1px solid #E7E2D6;font-size:14px;"
                f"font-weight:700;color:#12241D;text-align:right'>{html.escape(value)}</td>"
                "</tr>"
            )
        details_html = (
            "<table role='presentation' cellpadding='0' cellspacing='0' width='100%' "
            "style='margin:6px 0 20px;border-collapse:collapse'>"
            + "".join(rows)
            + "</table>"
        )
    cta_html = (
        "<table role='presentation' cellpadding='0' cellspacing='0' style='margin:24px 0 4px'>"
        "<tr><td style='border-radius:12px;background:#0E6B4F'>"
        f"<a href='{html.escape(cta_url)}' style='display:inline-block;padding:13px 22px;"
        "font-size:14px;font-weight:800;color:#FFFFFF;text-decoration:none;border-radius:12px'>"
        f"{html.escape(cta_label)}</a></td></tr></table>"
        if cta_url
        else ""
    )
    footer_note_html = (
        f"<p style='margin:0 0 8px;font-size:12px;line-height:1.6;color:#6E7A73'>"
        f"{html.escape(footer_note)}</p>"
        if footer_note
        else ""
    )
    return (
        "<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'>"
        "<meta name='viewport' content='width=device-width,initial-scale=1'></head>"
        "<body style='margin:0;padding:0;background:#F7F5EF'>"
        f"{preheader_html}"
        "<table role='presentation' cellpadding='0' cellspacing='0' width='100%' "
        "style='background:#F7F5EF;padding:28px 14px'>"
        "<tr><td align='center'>"
        "<table role='presentation' cellpadding='0' cellspacing='0' width='100%' "
        "style='max-width:600px;border-collapse:separate'>"
        "<tr><td style='padding:0 6px 16px'>"
        "<table role='presentation' cellpadding='0' cellspacing='0' width='100%'>"
        "<tr>"
        "<td style='font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:800;"
        "letter-spacing:-0.02em;color:#082A20'>RoadMan "
        "<span style='color:#0E6B4F'>Fresh</span></td>"
        "<td align='right' style='font-family:Arial,Helvetica,sans-serif;font-size:11px;"
        "font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6E7A73'>"
        "Accra delivery</td>"
        "</tr></table></td></tr>"
        "<tr><td style='background:#FFFFFF;border:1px solid #E7E2D6;border-radius:22px;"
        "padding:30px 28px;font-family:Arial,Helvetica,sans-serif;box-shadow:0 12px 30px rgba(8,42,32,0.06)'>"
        f"{badge_html}"
        f"<h1 style='margin:0 0 16px;font-size:24px;line-height:1.2;letter-spacing:-0.02em;"
        f"color:#082A20'>{safe_title}</h1>"
        f"{paragraphs_html}{details_html}{cta_html}"
        "</td></tr>"
        "<tr><td style='padding:18px 10px 0;text-align:center;font-family:Arial,Helvetica,sans-serif'>"
        f"{footer_note_html}"
        "<p style='margin:0;font-size:11px;line-height:1.6;color:#8A948F'>"
        "RoadMan Delivery · Accra, Ghana<br>"
        "You are receiving this email because you have a RoadMan account."
        "</p></td></tr>"
        "</table></td></tr></table></body></html>"
    )


def _public_url(path: str = "") -> str:
    base = settings.PUBLIC_WEB_URL.rstrip("/")
    if not path:
        return base
    return f"{base}/{path.lstrip('/')}"


def _send_html(*, to: str, subject: str, html_body: str) -> bool:
    try:
        return send_email(to=to, subject=subject, html_body=html_body)
    except Exception:
        logger.exception("Email send failed for %s (%s)", to, subject)
        return False


def send_email_verification_code(
    *, to: str, full_name: str, code: str, expires_minutes: int
) -> bool:
    first_name = (full_name or "there").split()[0]
    body = _fresh_email_layout(
        "Verify your email address",
        [
            f"Hi {first_name}, enter this 6-digit code to finish verifying your RoadMan email.",
            f"The code expires in {expires_minutes} minutes. Never share it with anyone.",
        ],
        preheader=f"Your RoadMan verification code: {code}",
        badge="Email verification",
        details=[("Verification code", code), ("Expires", f"{expires_minutes} minutes")],
        footer_note="If you did not request this code, you can safely ignore this email.",
    )
    return _send_html(to=to, subject=f"RoadMan verification code: {code}", html_body=body)


def send_welcome_email(
    *, to: str, full_name: str, role: str, business_name: str | None = None
) -> bool:
    first_name = (full_name or "there").split()[0]
    role_key = (role or "customer").lower()
    if role_key == "vendor":
        store = business_name or "your storefront"
        title = "Welcome to RoadMan Fresh"
        paragraphs = [
            f"Hi {first_name}, your vendor account for {store} is ready.",
            "Verify your email, complete your storefront details and upload your business documents. Our team reviews every vendor before the store goes live.",
        ]
        cta_url, cta_label = _public_url("/vendor"), "Open vendor workspace"
    elif role_key == "rider":
        title = "Welcome to the RoadMan rider team"
        paragraphs = [
            f"Hi {first_name}, your rider account is ready to set up.",
            "Verify your email, complete your onboarding profile and upload your identity and vehicle documents. Once approved, you can go online and start accepting jobs.",
        ]
        cta_url, cta_label = _public_url("/rider"), "Open rider workspace"
    else:
        title = "Welcome to RoadMan Fresh"
        paragraphs = [
            f"Hi {first_name}, your RoadMan account is ready.",
            "Shop food, pharmacy, everyday goods and auto care from local vendors, then follow your delivery from order to doorstep.",
        ]
        cta_url, cta_label = _public_url("/"), "Start shopping"
    body = _fresh_email_layout(
        title,
        paragraphs,
        preheader="Your RoadMan account is ready.",
        badge="Welcome aboard",
        cta_url=cta_url,
        cta_label=cta_label,
        footer_note="Verify your email from your account page to unlock ordering.",
    )
    return _send_html(to=to, subject=f"Welcome to RoadMan, {first_name}", html_body=body)


def send_rider_application_submitted(*, to: str, full_name: str) -> bool:
    first_name = (full_name or "there").split()[0]
    body = _fresh_email_layout(
        "We received your rider application",
        [
            f"Hi {first_name}, thanks for submitting your rider profile and delivery modes.",
            "Our verification team is reviewing your details and documents. We will email you as soon as there is an update.",
            "You can track document status from your rider workspace in the meantime.",
        ],
        preheader="Your rider application is under review.",
        badge="Application received",
        cta_url=_public_url("/rider"),
        cta_label="View rider workspace",
        footer_note="Make sure your email is verified so we can reach you about your application.",
    )
    return _send_html(to=to, subject="RoadMan rider application received", html_body=body)


def send_vendor_application_submitted(
    *, to: str, full_name: str, business_name: str
) -> bool:
    first_name = (full_name or "there").split()[0]
    body = _fresh_email_layout(
        "We received your vendor application",
        [
            f"Hi {first_name}, we have your storefront details for {business_name}.",
            "Upload any remaining business documents and verify your email. Our team reviews every storefront before it goes live on RoadMan.",
        ],
        preheader=f"{business_name} is being set up on RoadMan.",
        badge="Application received",
        details=[("Storefront", business_name)],
        cta_url=_public_url("/vendor"),
        cta_label="Open vendor workspace",
        footer_note="We will email you when your storefront is approved or if we need anything else.",
    )
    return _send_html(to=to, subject="RoadMan vendor application received", html_body=body)


def send_verification_document_reviewed(
    *,
    to: str,
    full_name: str,
    kind_label: str,
    approved: bool,
    note: str | None = None,
    role: str = "rider",
) -> bool:
    first_name = (full_name or "there").split()[0]
    path = "/vendor" if role == "vendor" else "/rider"
    if approved:
        title = f"{kind_label} approved"
        paragraphs = [
            f"Hi {first_name}, your {kind_label.lower()} has been approved.",
            "You can upload any remaining documents or continue setting up your workspace.",
        ]
        subject = f"RoadMan: {kind_label} approved"
        badge = "Document approved"
    else:
        title = f"{kind_label} needs attention"
        paragraphs = [
            f"Hi {first_name}, your {kind_label.lower()} could not be approved.",
            "Upload a new copy from your verification panel and our team will review it again.",
        ]
        if note:
            paragraphs.insert(1, f"Reviewer note: {note}")
        subject = f"RoadMan: {kind_label} needs attention"
        badge = "Document rejected"
    body = _fresh_email_layout(
        title,
        paragraphs,
        preheader=title,
        badge=badge,
        accent="#0E6B4F" if approved else "#B42318",
        details=[("Document", kind_label), ("Status", "Approved" if approved else "Rejected")]
        + ([("Note", note)] if note and not approved else []),
        cta_url=_public_url(path),
        cta_label="Open verification panel",
    )
    return _send_html(to=to, subject=subject, html_body=body)


def send_vendor_verification_update(
    *,
    to: str,
    full_name: str,
    vendor_name: str,
    approved: bool,
    note: str | None = None,
) -> bool:
    first_name = (full_name or "there").split()[0]
    if approved:
        title = "Your storefront is live"
        paragraphs = [
            f"Hi {first_name}, {vendor_name} has been approved and is now live on RoadMan Fresh.",
            "Add your products, keep your pickup details accurate and start receiving orders.",
        ]
        subject = f"{vendor_name} is approved on RoadMan"
        badge = "Storefront approved"
    else:
        title = "Your storefront needs changes"
        paragraphs = [
            f"Hi {first_name}, {vendor_name} was not approved in its current form.",
            "Review the note below, update your details or documents, then resubmit for review.",
        ]
        if note:
            paragraphs.insert(1, f"Reviewer note: {note}")
        subject = f"Update needed for {vendor_name} on RoadMan"
        badge = "Review update"
    body = _fresh_email_layout(
        title,
        paragraphs,
        preheader=title,
        badge=badge,
        accent="#0E6B4F" if approved else "#B42318",
        details=[("Storefront", vendor_name), ("Status", "Approved" if approved else "Not approved")]
        + ([("Note", note)] if note and not approved else []),
        cta_url=_public_url("/vendor"),
        cta_label="Open vendor workspace",
    )
    return _send_html(to=to, subject=subject, html_body=body)


def send_vendor_status_update(
    *, to: str, full_name: str, vendor_name: str, is_active: bool, note: str | None = None
) -> bool:
    first_name = (full_name or "there").split()[0]
    if is_active:
        title = f"{vendor_name} is active again"
        paragraphs = [f"Hi {first_name}, your storefront has been reactivated on RoadMan."]
        badge = "Storefront active"
    else:
        title = f"{vendor_name} has been paused"
        paragraphs = [
            f"Hi {first_name}, your storefront has been paused by the RoadMan team and is not accepting orders.",
        ]
        if note:
            paragraphs.append(f"Note: {note}")
        badge = "Storefront paused"
    body = _fresh_email_layout(
        title,
        paragraphs,
        preheader=title,
        badge=badge,
        accent="#0E6B4F" if is_active else "#B42318",
        details=[("Storefront", vendor_name)],
        cta_url=_public_url("/vendor"),
        cta_label="Open vendor workspace",
    )
    return _send_html(to=to, subject=f"RoadMan: {vendor_name} status updated", html_body=body)


def send_partner_account_update(
    *, to: str, full_name: str, approved: bool
) -> bool:
    first_name = (full_name or "there").split()[0]
    if approved:
        title = "Your rider account is approved"
        paragraphs = [
            f"Hi {first_name}, your RoadMan rider account has been verified.",
            "Go online in the rider workspace when you are ready to receive nearby delivery jobs.",
        ]
        subject = "Your RoadMan rider account is approved"
        badge = "Account approved"
    else:
        title = "Your rider verification changed"
        paragraphs = [
            f"Hi {first_name}, your rider account verification was removed.",
            "Complete or update your profile and documents, then wait for the team to review your account again.",
        ]
        subject = "RoadMan rider verification update"
        badge = "Verification paused"
    body = _fresh_email_layout(
        title,
        paragraphs,
        preheader=title,
        badge=badge,
        accent="#0E6B4F" if approved else "#B42318",
        cta_url=_public_url("/rider"),
        cta_label="Open rider workspace",
    )
    return _send_html(to=to, subject=subject, html_body=body)


_DELIVERY_MODE_LABELS = {
    "walk": "Walk",
    "cycle": "Cycle",
    "moto": "Moto",
    "drive": "Drive",
}


def send_partner_mode_update(
    *,
    to: str,
    full_name: str,
    mode: str,
    approved: bool,
    note: str | None = None,
) -> bool:
    first_name = (full_name or "there").split()[0]
    mode_label = _DELIVERY_MODE_LABELS.get(mode, mode.title())
    if approved:
        title = f"{mode_label} delivery approved"
        paragraphs = [
            f"Hi {first_name}, your {mode_label.lower()} delivery mode has been approved.",
            "Select it as your active mode and go online when you are ready to accept jobs.",
        ]
        subject = f"RoadMan: {mode_label} delivery approved"
        badge = "Mode approved"
    else:
        title = f"{mode_label} delivery not approved"
        paragraphs = [
            f"Hi {first_name}, your {mode_label.lower()} delivery mode was not approved.",
            "Check the reviewer note, update the required details or documents, then resubmit.",
        ]
        if note:
            paragraphs.insert(1, f"Reviewer note: {note}")
        subject = f"RoadMan: {mode_label} delivery needs attention"
        badge = "Mode update"
    body = _fresh_email_layout(
        title,
        paragraphs,
        preheader=title,
        badge=badge,
        accent="#0E6B4F" if approved else "#B42318",
        details=[("Delivery mode", mode_label), ("Status", "Approved" if approved else "Not approved")]
        + ([("Note", note)] if note and not approved else []),
        cta_url=_public_url("/rider"),
        cta_label="Open rider workspace",
    )
    return _send_html(to=to, subject=subject, html_body=body)


def send_password_reset_email(
    *, to: str, full_name: str, reset_url: str, expires_minutes: int
) -> bool:
    first_name = (full_name or "there").split()[0]
    body = _fresh_email_layout(
        "Reset your RoadMan password",
        [
            f"Hi {first_name}, we received a request to reset your RoadMan password.",
            f"Use the button below within {expires_minutes} minutes. The link works once and then expires.",
            "If you did not ask for this, ignore this email and your password will stay the same.",
        ],
        preheader="Reset your RoadMan password.",
        badge="Password reset",
        cta_url=reset_url,
        cta_label="Choose a new password",
        footer_note="For your security, RoadMan will never ask you to share this link or your password.",
    )
    return _send_html(to=to, subject="Reset your RoadMan password", html_body=body)


def send_password_changed_email(*, to: str, full_name: str) -> bool:
    first_name = (full_name or "there").split()[0]
    body = _fresh_email_layout(
        "Your password was changed",
        [
            f"Hi {first_name}, your RoadMan password was just changed.",
            "If this was you, no further action is needed. If you did not make this change, reset your password immediately and contact RoadMan support.",
        ],
        preheader="Your RoadMan password was changed.",
        badge="Security alert",
        accent="#B42318",
        cta_url=_public_url("/login"),
        cta_label="Go to login",
    )
    return _send_html(to=to, subject="RoadMan password changed", html_body=body)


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
                user_id=customer.id,
                email=customer.email,
                phone=customer.phone,
                subject=f"RoadMan order {ref} — {title}",
                body=body,
                sms=f"RoadMan: {body}",
                push_title=title,
                push_body=body,
            )
        ] if customer else []

    def for_vendor(title: str, body: str) -> list[Notification]:
        return [
            Notification(
                audience="vendor",
                user_id=vendor_owner.id,
                email=vendor_owner.email,
                phone=vendor_owner.phone,
                subject=f"RoadMan order {ref} — {title}",
                body=body,
                sms=f"RoadMan vendor: {body}",
                push_title=title,
                push_body=body,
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
            rider_body = (
                f"Order {ref} is assigned to you. Pickup at "
                f"{order.pickup_address or 'the vendor location'}."
            )
            out.append(
                Notification(
                    audience="rider",
                    user_id=rider.id,
                    email=rider.email,
                    phone=rider.phone,
                    subject=f"RoadMan job {ref}",
                    body=rider_body,
                    sms=(
                        f"RoadMan job: order {ref}. Pickup at {_short_address(order.pickup_address)}. "
                        "Open the rider app for details."
                    ),
                    push_title="New delivery job",
                    push_body=rider_body,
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


def _dispatch_order_pushes(
    db: Session, order: Order, notes: list[Notification], event: str
) -> None:
    if not settings.push_notifications_enabled:
        return
    recipient_ids = {note.user_id for note in notes if note.user_id}
    if not recipient_ids:
        return
    tokens = db.scalars(
        select(DeviceToken).where(
            DeviceToken.user_id.in_(recipient_ids),
            DeviceToken.is_active.is_(True),
        )
    ).all()
    tokens_by_user: dict[uuid.UUID, list[DeviceToken]] = {}
    for device in tokens:
        tokens_by_user.setdefault(device.user_id, []).append(device)

    messages: list[PushMessage] = []
    for note in notes:
        if not note.user_id:
            continue
        for device in tokens_by_user.get(note.user_id, []):
            messages.append(
                PushMessage(
                    token=device.token,
                    title=note.push_title or note.subject,
                    body=note.push_body or note.body,
                    data={
                        "order_id": str(order.id),
                        "event": event,
                        "audience": note.audience,
                    },
                )
            )
    if not messages:
        return
    invalid_tokens = send_push(messages)
    if invalid_tokens:
        for device in db.scalars(
            select(DeviceToken).where(DeviceToken.token.in_(invalid_tokens))
        ).all():
            device.is_active = False
        db.commit()


def notify_order_event(order_id: uuid.UUID, event: str) -> None:
    if not (
        settings.email_notifications_enabled
        or settings.sms_notifications_enabled
        or settings.push_notifications_enabled
    ):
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
        notes = _order_notifications(order, rider, event)
        for note in notes:
            if note.email:
                send_email(
                    to=note.email,
                    subject=note.subject,
                    html_body=_email_layout(note.subject, [note.body], order_url if note.audience == "customer" else None),
                )
            if note.phone:
                send_sms(to=note.phone, content=note.sms)
        _dispatch_order_pushes(db, order, notes, event)
    except Exception:
        logger.exception("Order notification failed for %s (%s)", order_id, event)
    finally:
        db.close()


def notify_order_event_async(order_id: uuid.UUID, event: str) -> None:
    threading.Thread(target=notify_order_event, args=(order_id, event), daemon=True).start()
