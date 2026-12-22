from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.base import utcnow
from app.models.device_token import DeviceToken
from app.models.user import User
from app.schemas.notification import (
    DeviceTokenOut,
    DeviceTokenRegister,
    DeviceTokenUnregister,
)

router = APIRouter(prefix="/notifications", tags=["notifications"])

AUTHED_USER = Annotated[User, Depends(get_current_user)]
DB_SESSION = Annotated[Session, Depends(get_db)]


def _upsert_device_token(
    db: Session, *, user_id, token: str, platform: str
) -> DeviceToken:
    device = db.scalar(select(DeviceToken).where(DeviceToken.token == token))
    now = utcnow()
    if device is None:
        device = DeviceToken(
            user_id=user_id,
            token=token,
            platform=platform,
            is_active=True,
            last_seen_at=now,
        )
        db.add(device)
    else:
        # A device that switches accounts must only receive the new account's
        # order updates. Reassigning keeps the token unique per installation.
        device.user_id = user_id
        device.platform = platform
        device.is_active = True
        device.last_seen_at = now
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        device = db.scalar(select(DeviceToken).where(DeviceToken.token == token))
        if device is None:
            raise
        device.user_id = user_id
        device.platform = platform
        device.is_active = True
        device.last_seen_at = now
        db.commit()
    db.refresh(device)
    return device


@router.post("/device-tokens", response_model=DeviceTokenOut)
def register_device_token(
    payload: DeviceTokenRegister,
    current_user: AUTHED_USER,
    db: DB_SESSION,
) -> DeviceToken:
    return _upsert_device_token(
        db,
        user_id=current_user.id,
        token=payload.token,
        platform=payload.platform,
    )


@router.delete("/device-tokens", status_code=status.HTTP_204_NO_CONTENT)
def unregister_device_token(
    payload: DeviceTokenUnregister,
    current_user: AUTHED_USER,
    db: DB_SESSION,
) -> Response:
    device = db.scalar(
        select(DeviceToken).where(
            DeviceToken.token == payload.token,
            DeviceToken.user_id == current_user.id,
        )
    )
    if device is not None and device.is_active:
        device.is_active = False
        db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
