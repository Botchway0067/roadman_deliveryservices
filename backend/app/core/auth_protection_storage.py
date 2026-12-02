from functools import lru_cache

from limits.storage import Storage, storage_from_string

from app.core.config import settings


@lru_cache
def get_rate_limit_storage() -> Storage:
    return storage_from_string(settings.REDIS_URL if settings.is_production else "memory://")
