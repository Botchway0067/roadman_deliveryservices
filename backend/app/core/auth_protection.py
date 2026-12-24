from __future__ import annotations

import hashlib
import logging
from collections import defaultdict, deque
from dataclasses import dataclass, field
from threading import Lock
from time import monotonic

from fastapi import HTTPException, Request, Response, status
from limits import parse
from limits.storage import storage_from_string
from limits.strategies import FixedWindowRateLimiter

from app.core.auth_protection_storage import get_rate_limit_storage
from app.core.config import settings

logger = logging.getLogger(__name__)


@dataclass
class _AttemptState:
    failures: int = 0
    blocked_until: float = 0
    windows: deque[float] = field(default_factory=lambda: deque(maxlen=30))


class AuthProtection:
    def __init__(self) -> None:
        self._lock = Lock()
        self._attempts: dict[str, _AttemptState] = defaultdict(_AttemptState)
        self._rate_limiter = FixedWindowRateLimiter(get_rate_limit_storage())
        self._memory_rate_limiter = FixedWindowRateLimiter(
            storage_from_string("memory://")
        )

    def _hit_rate_limit(self, limit, key: str) -> bool:
        try:
            return self._rate_limiter.hit(limit, key)
        except Exception:
            logger.exception(
                "Rate-limit storage failed at runtime; switching to in-memory rate limiting"
            )
            self._rate_limiter = self._memory_rate_limiter
            return self._rate_limiter.hit(limit, key)

    @staticmethod
    def _client_ip(request: Request) -> str:
        return request.client.host if request.client else "unknown"

    @staticmethod
    def _key(*parts: str) -> str:
        return hashlib.sha256("|".join(parts).encode()).hexdigest()

    @staticmethod
    def _too_many() -> HTTPException:
        return HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many authentication attempts. Please try again later.",
            headers={"Retry-After": "900"},
        )

    def check_request(self, request: Request, scope: str) -> str:
        ip = self._client_ip(request)
        key = self._key(scope, ip)
        limit = parse(f"{settings.AUTH_RATE_LIMIT_PER_MINUTE} per minute")
        if not self._hit_rate_limit(limit, key):
            raise self._too_many()

        now = monotonic()
        with self._lock:
            state = self._attempts[key]
            if state.blocked_until > now:
                raise self._too_many()
            if state.blocked_until:
                state.blocked_until = 0
                state.failures = 0
                state.windows.clear()
        return key

    @staticmethod
    def add_security_headers(response: Response) -> None:
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(self)"
        response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
        if settings.is_production:
            response.headers["Strict-Transport-Security"] = (
                "max-age=31536000; includeSubDomains"
            )

    def record_failure(self, key: str) -> None:
        now = monotonic()
        with self._lock:
            state = self._attempts[key]
            while state.windows and now - state.windows[0] >= 60:
                state.windows.popleft()
            state.windows.append(now)
            state.failures += 1
            if len(state.windows) >= settings.AUTH_MAX_FAILURES_PER_WINDOW:
                state.blocked_until = now + settings.AUTH_LOCKOUT_SECONDS

    def record_success(self, key: str) -> None:
        now = monotonic()
        with self._lock:
            state = self._attempts[key]
            state.failures = 0
            state.windows.clear()
            if state.blocked_until <= now:
                state.blocked_until = 0


auth_protection = AuthProtection()
