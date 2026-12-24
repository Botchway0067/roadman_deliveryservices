import unittest
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

from fastapi import HTTPException
from limits.storage import MemoryStorage

from app.core.auth_protection import AuthProtection
from app.core.auth_protection_storage import get_rate_limit_storage
from app.core.config import settings


class _FailingStorage(MemoryStorage):
    def incr(self, *args, **kwargs):
        raise ConnectionError("redis unavailable")


class AuthRateLimitTests(unittest.TestCase):
    @staticmethod
    def _request():
        return SimpleNamespace(client=SimpleNamespace(host="127.0.0.1"))

    def test_runtime_storage_failure_falls_back_to_memory(self):
        with (
            patch(
                "app.core.auth_protection.get_rate_limit_storage",
                return_value=_FailingStorage(),
            ),
            patch.object(settings, "AUTH_RATE_LIMIT_PER_MINUTE", 1),
        ):
            protection = AuthProtection()
            scope = f"fallback-{uuid4()}"

            protection.check_request(self._request(), scope)

            with self.assertRaises(HTTPException) as raised:
                protection.check_request(self._request(), scope)
            self.assertEqual(raised.exception.status_code, 429)

    def test_unreachable_redis_falls_back_to_memory(self):
        get_rate_limit_storage.cache_clear()
        try:
            with (
                patch.object(settings, "ENV", "production"),
                patch.object(settings, "REDIS_URL", "redis://redis:6379/0"),
                patch("app.core.auth_protection_storage.ConnectionPool.from_url"),
                patch("app.core.auth_protection_storage.RedisStorage") as redis_storage,
            ):
                redis_storage.return_value.check.return_value = False
                storage = get_rate_limit_storage()

            self.assertIsInstance(storage, MemoryStorage)
        finally:
            get_rate_limit_storage.cache_clear()

    def test_invalid_redis_configuration_falls_back_to_memory(self):
        get_rate_limit_storage.cache_clear()
        try:
            with (
                patch.object(settings, "ENV", "production"),
                patch.object(settings, "REDIS_URL", "not-a-redis-url"),
                patch(
                    "app.core.auth_protection_storage.ConnectionPool.from_url",
                    side_effect=ValueError("invalid redis url"),
                ),
            ):
                storage = get_rate_limit_storage()

            self.assertIsInstance(storage, MemoryStorage)
        finally:
            get_rate_limit_storage.cache_clear()


if __name__ == "__main__":
    unittest.main()
