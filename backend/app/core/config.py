from functools import lru_cache
from urllib.parse import parse_qs, urlsplit

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    APP_NAME: str = "RoadMan Delivery"
    ENV: str = "development"
    DEBUG: bool = False
    # Apply pending Alembic migrations before serving traffic in production.
    # Kept on by default so a deploy cannot start new code against an old schema.
    RUN_MIGRATIONS_ON_STARTUP: bool = True
    API_V1_PREFIX: str = "/api/v1"

    JWT_SECRET: str = "change-me"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    DATABASE_URL: str = "postgresql+psycopg://roadman:roadman_dev_password@db:5432/roadman"
    REDIS_URL: str = "redis://redis:6379/0"

    CORS_ORIGINS: str = "http://localhost:3000"
    AUTH_RATE_LIMIT_PER_MINUTE: int = 10
    AUTH_MAX_FAILURES_PER_WINDOW: int = 8
    AUTH_LOCKOUT_SECONDS: int = 900

    PUBLIC_WEB_URL: str = "https://roadmandelivery.vercel.app"

    RESEND_API_KEY: str = ""
    RESEND_FROM_EMAIL: str = "RoadMan <no-reply@roadman.app>"
    HUBTEL_SMS_CLIENT_ID: str = ""
    HUBTEL_SMS_CLIENT_SECRET: str = ""
    HUBTEL_SMS_SENDER_ID: str = "RoadMan"

    # Expo push notifications (free service, no key required). Kept off by
    # default so tests and unconfigured deployments never call out to Expo.
    PUSH_NOTIFICATIONS_ENABLED: bool = False
    EXPO_PUSH_ACCESS_TOKEN: str = ""

    HUBTEL_PAYMENTS_API_ID: str = ""
    HUBTEL_PAYMENTS_API_KEY: str = ""
    HUBTEL_COLLECTION_ACCOUNT: str = ""
    PAYMENT_CALLBACK_BASE_URL: str = ""
    PAYMENT_CURRENCY: str = "GHS"

    ORDER_REQUEST_EXPIRY_MINUTES: int = 15
    RIDER_SEARCH_RADIUS_KM: float = 10.0
    RIDER_LOCATION_MAX_AGE_MINUTES: int = 5
    DISPATCH_WORKER_INTERVAL_SECONDS: int = 5
    DELIVERY_PROOF_DIR: str = "./private_delivery_proofs"
    DELIVERY_PROOF_MAX_BYTES: int = 5_242_880

    VERIFICATION_DOCUMENT_DIR: str = "./private_verification_docs"
    VERIFICATION_DOCUMENT_MAX_BYTES: int = 8_388_608

    # Public vendor listing photos. Files are re-encoded server-side before
    # storage and served through the read-only /media route. When Supabase
    # Storage credentials are configured, WebP files are stored in the bucket
    # instead of the local disk; local disk remains the fallback for dev/tests.
    VENDOR_MEDIA_DIR: str = "./private_vendor_media"
    VENDOR_MEDIA_MAX_BYTES: int = 8_388_608
    VENDOR_MEDIA_MAX_DIMENSION: int = 2048
    VENDOR_MEDIA_IMAGE_QUALITY: int = 85
    VENDOR_MEDIA_QUOTA_BYTES: int = 52_428_800
    SUPABASE_URL: str = "https://yzncoeohbcwoudhdpzcl.supabase.co"
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "RoadMan Delivery"
    SUPABASE_STORAGE_TIMEOUT_SECONDS: float = 30.0
    PHONE_OTP_TTL_SECONDS: int = 600
    PHONE_OTP_RESEND_SECONDS: int = 60
    PHONE_OTP_MAX_ATTEMPTS: int = 5
    REQUIRE_PHONE_VERIFICATION: bool = True

    # Email-first verification. Existing phone-verified accounts continue to
    # work while REQUIRE_EMAIL_VERIFICATION is false; once the Resend sending
    # domain is live, flip the flag to enforce email verification for everyone
    # (the migration grandfathers existing accounts).
    EMAIL_OTP_TTL_SECONDS: int = 600
    EMAIL_OTP_RESEND_SECONDS: int = 60
    EMAIL_OTP_MAX_ATTEMPTS: int = 5
    REQUIRE_EMAIL_VERIFICATION: bool = False
    PASSWORD_RESET_TTL_SECONDS: int = 1800
    PASSWORD_RESET_RESEND_SECONDS: int = 60

    @property
    def is_production(self) -> bool:
        return self.ENV.strip().lower() in {"production", "prod"}

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def email_notifications_enabled(self) -> bool:
        return bool(self.RESEND_API_KEY.strip())

    @property
    def sms_notifications_enabled(self) -> bool:
        return bool(self.HUBTEL_SMS_CLIENT_ID.strip() and self.HUBTEL_SMS_CLIENT_SECRET.strip())

    @property
    def push_notifications_enabled(self) -> bool:
        return bool(self.PUSH_NOTIFICATIONS_ENABLED)

    @property
    def supabase_storage_enabled(self) -> bool:
        return bool(
            self.SUPABASE_URL.strip()
            and self.SUPABASE_SERVICE_ROLE_KEY.strip()
            and self.SUPABASE_STORAGE_BUCKET.strip()
        )

    @property
    def hubtel_payments_enabled(self) -> bool:
        return bool(
            self.HUBTEL_PAYMENTS_API_ID.strip()
            and self.HUBTEL_PAYMENTS_API_KEY.strip()
            and self.HUBTEL_COLLECTION_ACCOUNT.strip()
        )

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        if self.is_production:
            if self.JWT_SECRET == "change-me" or len(self.JWT_SECRET) < 32:
                raise ValueError("JWT_SECRET must be a unique value of at least 32 characters in production")
            database_url = urlsplit(self.DATABASE_URL)
            database_options = parse_qs(database_url.query)
            if database_url.scheme not in {"postgresql", "postgresql+psycopg"}:
                raise ValueError("DATABASE_URL must use PostgreSQL in production")
            if database_options.get("sslmode", [""])[-1] == "disable":
                raise ValueError("DATABASE_URL cannot disable TLS in production")
            if self.DEBUG:
                raise ValueError("DEBUG must be disabled in production")
            if "*" in self.CORS_ORIGINS:
                raise ValueError("CORS_ORIGINS cannot contain a wildcard in production")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
