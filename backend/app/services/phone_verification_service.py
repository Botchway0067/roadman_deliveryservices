from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.base import utcnow
from app.models.user import User
from app.services import notifications

logger = logging.getLogger(__name__)

OTP_LENGTH = 6


class PhoneVerificationError(ValueError):
    def __init__(self, message: str, *, status_code: int = 400, retry_after: int | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.retry_after = retry_after


def _as_utc(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)


def _digest(user_id, code: str) -> str:
    message = f"{user_id}:{code}".encode()
    return hmac.new(settings.JWT_SECRET.encode(), message, hashlib.sha256).hexdigest()


def issue_otp(db: Session, user: User) -> tuple[datetime, str | None]:
    """Send a one-time code to the user's phone. Returns (expires_at, dev_code)."""
    if not user.phone:
        raise PhoneVerificationError("Add a phone number to your account first")

    now = utcnow()
    if user.phone_otp_sent_at:
        elapsed = (now - _as_utc(user.phone_otp_sent_at)).total_seconds()
        if elapsed < settings.PHONE_OTP_RESEND_SECONDS:
            retry_after = int(settings.PHONE_OTP_RESEND_SECONDS - elapsed) + 1
            raise PhoneVerificationError(
                f"Wait {retry_after}s before requesting another code",
                status_code=429,
                retry_after=retry_after,
            )

    code = f"{secrets.randbelow(10 ** OTP_LENGTH):0{OTP_LENGTH}d}"
    expires_at = now + timedelta(seconds=settings.PHONE_OTP_TTL_SECONDS)
    user.phone_otp_hash = _digest(user.id, code)
    user.phone_otp_expires_at = expires_at
    user.phone_otp_attempts = 0
    user.phone_otp_sent_at = now
    db.commit()

    sms_sent = notifications.send_sms(
        to=user.phone,
        content=(
            f"RoadMan code: {code}. Expires in {settings.PHONE_OTP_TTL_SECONDS // 60} minutes. "
            "Never share this code."
        ),
    )
    email_sent = False
    if not sms_sent and settings.email_notifications_enabled:
        email_sent = notifications.send_email(
            to=user.email,
            subject="Your RoadMan verification code",
            html_body=(
                "<div style='font-family:Arial,sans-serif'>"
                "<p>Use this code to verify your phone number:</p>"
                f"<p style='font-size:28px;letter-spacing:6px;font-weight:700'>{code}</p>"
                f"<p>It expires in {settings.PHONE_OTP_TTL_SECONDS // 60} minutes.</p>"
                "</div>"
            ),
        )

    if sms_sent or email_sent:
        return expires_at, None
    if settings.is_production and not settings.PHONE_OTP_DEV_CODE:
        raise PhoneVerificationError(
            "Verification messages are not available right now. Try again shortly.",
            status_code=503,
        )
    logger.info("DEV phone verification code for %s: %s", user.phone, code)
    return expires_at, code


def verify_otp(db: Session, user: User, code: str) -> User:
    if not user.phone_otp_hash or not user.phone_otp_expires_at:
        raise PhoneVerificationError("Request a verification code first")
    if _as_utc(user.phone_otp_expires_at) <= utcnow():
        raise PhoneVerificationError("This code has expired; request a new one")
    if user.phone_otp_attempts >= settings.PHONE_OTP_MAX_ATTEMPTS:
        raise PhoneVerificationError("Too many incorrect attempts; request a new code", status_code=429)
    if not hmac.compare_digest(user.phone_otp_hash, _digest(user.id, code)):
        user.phone_otp_attempts += 1
        db.commit()
        raise PhoneVerificationError("That code is not correct")

    user.phone_verified_at = utcnow()
    user.phone_otp_hash = None
    user.phone_otp_expires_at = None
    user.phone_otp_attempts = 0
    db.commit()
    db.refresh(user)
    return user


def require_verified_phone(user: User) -> None:
    if not settings.REQUIRE_PHONE_VERIFICATION:
        return
    if not user.phone or user.phone_verified_at is None:
        raise PhoneVerificationError(
            "Verify your phone number before placing an order", status_code=403
        )
