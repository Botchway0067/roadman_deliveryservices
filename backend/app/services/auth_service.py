from __future__ import annotations

import re
import unicodedata

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import hash_password, verify_password
from app.models.enums import UserRole, VendorCategory
from app.models.rider import RiderProfile
from app.models.user import User
from app.models.vendor import Vendor
from app.services import notifications

_DUMMY_PASSWORD_HASH = hash_password("roadman-invalid-login-placeholder")

_GH_MOBILE_RE = re.compile(r"^[2-5]\d{8}$")


def normalize_phone(phone: str | None) -> str | None:
    if phone is None:
        return None
    digits = re.sub(r"[\s\-().]", "", phone.strip())
    if not digits:
        return None
    if digits.startswith("+233"):
        national = digits[4:]
    elif digits.startswith("233"):
        national = digits[3:]
    elif digits.startswith("0"):
        national = digits[1:]
    else:
        national = digits
    if not _GH_MOBILE_RE.fullmatch(national):
        raise ValueError("Enter a valid Ghana phone number, e.g. 024 123 4567")
    return f"+233{national}"


def get_user_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(User.email == email))


def _vendor_slug(name: str) -> str:
    normalized_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    slug = re.sub(r"[^a-z0-9]+", "-", normalized_name).strip("-")
    return slug[:120] or "vendor"


def _unique_vendor_slug(db: Session, name: str) -> str:
    base_slug = _vendor_slug(name)
    slug = base_slug
    suffix = 2
    while db.scalar(select(Vendor.id).where(Vendor.slug == slug)):
        suffix_text = f"-{suffix}"
        slug = f"{base_slug[:140 - len(suffix_text)]}{suffix_text}"
        suffix += 1
    return slug


def register_user(
    db: Session,
    *,
    email: str,
    full_name: str,
    password: str,
    phone: str | None,
    role: UserRole = UserRole.CUSTOMER,
    business_name: str | None = None,
    vendor_category: VendorCategory = VendorCategory.FOOD,
) -> User:
    if role not in (UserRole.CUSTOMER, UserRole.VENDOR, UserRole.RIDER):
        raise ValueError("Admin self-registration is not allowed")
    if get_user_by_email(db, email):
        raise ValueError("Email already registered")
    phone = normalize_phone(phone)
    if phone and db.scalar(select(User.id).where(User.phone == phone)):
        raise ValueError("Phone number already registered")

    try:
        user = User(
            email=email,
            full_name=full_name,
            phone=phone,
            hashed_password=hash_password(password),
            role=role,
        )
        db.add(user)
        db.flush()

        if role == UserRole.VENDOR:
            name = business_name or full_name
            suffix = 2
            while db.scalar(
                select(Vendor.id).where(func.lower(Vendor.name) == name.lower())
            ):
                suffix_text = f" {suffix}"
                name = f"{name[:120 - len(suffix_text)]}{suffix_text}"
                suffix += 1
            db.add(
                Vendor(
                    owner_id=user.id,
                    name=name,
                    category=vendor_category.value,
                    slug=_unique_vendor_slug(db, name),
                    is_active=True,
                    is_verified=False,
                )
            )
        elif role == UserRole.RIDER:
            db.add(
                RiderProfile(
                    user_id=user.id,
                    is_available=False,
                    is_verified=False,
                )
            )

        db.commit()
        db.refresh(user)
        notifications.notify_account_event_async(
            user.id,
            "welcome" if role == UserRole.CUSTOMER else "verification_pending",
        )
        return user
    except Exception:
        db.rollback()
        raise


def register_customer(
    db: Session,
    *,
    email: str,
    full_name: str,
    password: str,
    phone: str | None,
) -> User:
    return register_user(
        db,
        email=email,
        full_name=full_name,
        password=password,
        phone=phone,
    )


def authenticate(db: Session, *, email: str, password: str) -> User | None:
    user = get_user_by_email(db, email)
    password_hash = user.hashed_password if user else _DUMMY_PASSWORD_HASH
    if not verify_password(password, password_hash):
        return None
    if not user or not user.is_active:
        return None
    return user
