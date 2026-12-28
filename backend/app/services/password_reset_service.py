from __future__ import annotations

import hashlib
import hmac
import logging
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.models.base import utcnow
from app.models.user import User

logger = logging.getLogger(__name__)

RESET_TOKEN_BYTES = 32


class PasswordResetError(ValueError):
    def __init__(self, message: str, *, status_code: int = 400):
        super().__init__(message)
        self.status_code = status_code


def _as_utc(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)


def _digest(token: str) -> str:
    return hmac.new(
        settings.JWT_SECRET.encode(), f"password-reset:{token}".encode(), hashlib.sha256
    ).hexdigest()


def request_reset(db: Session, *, email: str) -> tuple[User | None, str | None]:
    """Create a single-use reset token for an active account.

    Returns (user, token) when a new token was issued. Unknown accounts return
    (None, None) so callers can reply with a generic message.
    """
    normalized = email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized))
    if not user or not user.is_active:
        return None, None

    now = utcnow()
    if user.password_reset_sent_at:
        elapsed = (now - _as_utc(user.password_reset_sent_at)).total_seconds()
        if elapsed < settings.PASSWORD_RESET_RESEND_SECONDS:
            return None, None

    token = secrets.token_urlsafe(RESET_TOKEN_BYTES)
    user.password_reset_token_hash = _digest(token)
    user.password_reset_expires_at = now + timedelta(seconds=settings.PASSWORD_RESET_TTL_SECONDS)
    user.password_reset_sent_at = now
    db.commit()
    return user, token


def reset_url(token: str) -> str:
    from urllib.parse import quote

    base = settings.PUBLIC_WEB_URL.rstrip("/")
    return f"{base}/reset-password?token={quote(token)}"


def reset_password(db: Session, *, token: str, new_password: str) -> User:
    if not token or not token.strip():
        raise PasswordResetError("This reset link is invalid or has expired")
    user = db.scalar(
        select(User).where(User.password_reset_token_hash == _digest(token.strip()))
    )
    if (
        not user
        or not user.is_active
        or not user.password_reset_expires_at
        or _as_utc(user.password_reset_expires_at) <= utcnow()
    ):
        raise PasswordResetError("This reset link is invalid or has expired")
    user.hashed_password = hash_password(new_password)
    user.password_reset_token_hash = None
    user.password_reset_expires_at = None
    user.password_reset_sent_at = None
    # Any pending email OTP stays valid; only the password changes here.
    db.commit()
    db.refresh(user)
    return user
