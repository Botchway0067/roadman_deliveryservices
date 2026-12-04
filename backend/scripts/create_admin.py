import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.session import SessionLocal
from app.models.user import User
from app.models.enums import UserRole
from app.core.security import hash_password


def require_env(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise SystemExit(f"Missing required environment variable: {name}")
    return value


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a RoadMan admin account or reset its password.")
    parser.add_argument("--reset-password", action="store_true", help="Reset the password of an existing account.")
    args = parser.parse_args()

    email = require_env("ROADMAN_ADMIN_EMAIL").lower()
    password = require_env("ROADMAN_ADMIN_PASSWORD")
    full_name = os.getenv("ROADMAN_ADMIN_NAME", "RoadMan Admin").strip() or "RoadMan Admin"

    if "@" not in email:
        raise SystemExit("ROADMAN_ADMIN_EMAIL must be a valid email address")
    if len(password) < 12:
        raise SystemExit("ROADMAN_ADMIN_PASSWORD must be at least 12 characters")

    db = SessionLocal()
    try:
        existing = db.query(User).filter(User.email == email).first()
        if existing:
            if not args.reset_password:
                print(f"Admin already exists: {existing.email} role={existing.role.value}")
                return
            existing.hashed_password = hash_password(password)
            existing.role = UserRole.ADMIN
            existing.is_active = True
            existing.is_verified = True
            db.commit()
            print(f"Password reset: {existing.email} role={existing.role.value}")
            return

        user = User(
            email=email,
            full_name=full_name,
            hashed_password=hash_password(password),
            role=UserRole.ADMIN,
            is_active=True,
            is_verified=True,
        )
        db.add(user)
        db.commit()
        print(f"Admin created: {user.email} role={user.role.value}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
