import logging
from functools import lru_cache

from limits.storage import RedisStorage, Storage, storage_from_string
from redis import ConnectionPool

from app.core.config import settings

logger = logging.getLogger(__name__)


@lru_cache
def get_rate_limit_storage() -> Storage:
    if not settings.is_production or not settings.REDIS_URL.strip():
        return storage_from_string("memory://")

    try:
        pool = ConnectionPool.from_url(
            settings.REDIS_URL,
            socket_connect_timeout=2,
            socket_timeout=2,
        )
        storage = RedisStorage(settings.REDIS_URL, connection_pool=pool)
        if storage.check():
            return storage
    except Exception:
        logger.exception("Redis rate-limit storage initialization failed")

    logger.warning(
        "REDIS_URL is not reachable; falling back to in-memory rate limiting. "
        "Limits are per-process until Redis is configured."
    )
    return storage_from_string("memory://")
