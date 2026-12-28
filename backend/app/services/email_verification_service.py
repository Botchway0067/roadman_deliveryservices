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


class EmailVerificationError(ValueError):
    def __init__(self, message: str, *, status_code: int = 400, retry_after: int | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.retry_after = retry_after


def _as_utc(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)


def _digest(user_id, code: str) -> str:
    message = f"email:{user_id}:{code}".encode()
    return hmac.new(settings.JWT_SECRET.encode(), message, hashlib.sha256).hexdigest()


def issue_otp(db: Session, user: User) -> tuple[datetime, str | None]:
    """Send a one-time code to the user's email. Returns (expires_at, dev_code)."""
    if not user.email:
        raise EmailVerificationError("Add an email address to your account first")
    if user.email_verified_at is not None:
        raise EmailVerificationError("Your email address is already verified")

    now = utcnow()
    if user.email_otp_sent_at:
        elapsed = (now - _as_utc(user.email_otp_sent_at)).total_seconds()
        if elapsed < settings.EMAIL_OTP_RESEND_SECONDS:
            retry_after = int(settings.EMAIL_OTP_RESEND_SECONDS - elapsed) + 1
            raise EmailVerificationError(
                f"Wait {retry_after}s before requesting another code",
                status_code=429,
                retry_after=retry_after,
            )

    code = f"{secrets.randbelow(10 ** OTP_LENGTH):0{OTP_LENGTH}d}"
    expires_at = now + timedelta(seconds=settings.EMAIL_OTP_TTL_SECONDS)
    user.email_otp_hash = _digest(user.id, code)
    user.email_otp_expires_at = expires_at
    user.email_otp_attempts = 0
    user.email_otp_sent_at = now

    sent = notifications.send_email_verification_code(
        to=user.email,
        full_name=user.full_name,
        code=code,
        expires_minutes=settings.EMAIL_OTP_TTL_SECONDS // 60,
    )
    if not sent:
        db.rollback()
        if settings.is_production:
            raise EmailVerificationError(
                "Verification emails are not available right now. Try again shortly.",
                status_code=503,
            )
        # Local/dev fallback when Resend is not configured yet.
        user.email_otp_hash = _digest(user.id, code)
        user.email_otp_expires_at = expires_at
        user.email_otp_attempts = 0
        user.email_otp_sent_at = now
        db.commit()
        logger.info("DEV email verification code for %s: %s", user.email, code)
        return expires_at, code

    db.commit()
    return expires_at, None


def verify_otp(db: Session, user: User, code: str) -> User:
    if not user.email_otp_hash or not user.email_otp_expires_at:
        raise EmailVerificationError("Request a verification code first")
    if _as_utc(user.email_otp_expires_at) <= utcnow():
        raise EmailVerificationError("This code has expired; request a new one")
    if user.email_otp_attempts >= settings.EMAIL_OTP_MAX_ATTEMPTS:
        raise EmailVerificationError(
            "Too many incorrect attempts; request a new code", status_code=429
        )
    if not hmac.compare_digest(user.email_otp_hash, _digest(user.id, code)):
        user.email_otp_attempts += 1
        db.commit()
        raise EmailVerificationError("That code is not correct")

    user.email_verified_at = utcnow()
    user.email_otp_hash = None
    user.email_otp_expires_at = None
    user.email_otp_attempts = 0
    db.commit()
    db.refresh(user)
    return user


def require_verified_email(user: User) -> None:
    if user.email_verified_at is None:
        raise EmailVerificationError(
            "Verify your email address before placing an order", status_code=403
        )


def require_contact_verification(user: User) -> None:
    """Gate orders on verified contact details with a safe email transition.

    - Once REQUIRE_EMAIL_VERIFICATION is enabled, email verification is mandatory.
    - Before then, a verified email or a legacy verified phone both pass.
    """
    if settings.REQUIRE_EMAIL_VERIFICATION:
        require_verified_email(user)
        return
    if user.email_verified_at is not None:
        return
    if user.phone_verified_at is not None:
        return
    raise EmailVerificationError(
        "Verify your email address before placing an order", status_code=403
    )
