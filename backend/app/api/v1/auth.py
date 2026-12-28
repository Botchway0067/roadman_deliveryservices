from __future__ import annotations

import asyncio
import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth_protection import auth_protection
from app.core.config import settings
from app.core.deps import get_current_user
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.db.session import get_db
from app.models.enums import VendorCategory
from app.models.user import User
from app.schemas.auth import (
    ChangePasswordRequest,
    EmailOtpOut,
    EmailOtpVerify,
    LoginRequest,
    PasswordResetConfirm,
    PasswordResetRequest,
    PasswordResetRequestOut,
    PhoneOtpOut,
    PhoneOtpVerify,
    PhoneUpdate,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
)
from app.schemas.user import UserOut
from app.services import (
    auth_service,
    email_verification_service,
    notifications,
    password_reset_service,
    phone_verification_service,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/me", response_model=UserOut)
def get_me(current_user: Annotated[User, Depends(get_current_user)]) -> User:
    return current_user


@router.patch("/phone", response_model=UserOut)
def update_phone(
    payload: PhoneUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    try:
        normalized = auth_service.normalize_phone(payload.phone)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    clash = db.scalar(
        select(User).where(User.phone == normalized, User.id != current_user.id)
    )
    if clash:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Phone number already registered")
    current_user.phone = normalized
    current_user.phone_verified_at = None
    current_user.phone_otp_hash = None
    current_user.phone_otp_expires_at = None
    current_user.phone_otp_attempts = 0
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/phone/send-otp", response_model=PhoneOtpOut)
def send_phone_otp(
    current_user: Annotated[User, Depends(get_current_user)],
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> PhoneOtpOut:
    try:
        expires_at, dev_code = phone_verification_service.issue_otp(db, current_user)
    except phone_verification_service.PhoneVerificationError as exc:
        headers = {"Retry-After": str(exc.retry_after)} if exc.retry_after else None
        raise HTTPException(status_code=exc.status_code, detail=str(exc), headers=headers) from exc
    response.headers["Cache-Control"] = "no-store"
    return PhoneOtpOut(
        message="Verification code sent",
        expires_at=expires_at,
        dev_code=dev_code,
    )


@router.post("/phone/verify-otp", response_model=UserOut)
def verify_phone_otp(
    payload: PhoneOtpVerify,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    try:
        return phone_verification_service.verify_otp(db, current_user, payload.code)
    except phone_verification_service.PhoneVerificationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post("/email/send-otp", response_model=EmailOtpOut)
def send_email_otp(
    current_user: Annotated[User, Depends(get_current_user)],
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> EmailOtpOut:
    try:
        expires_at, dev_code = email_verification_service.issue_otp(db, current_user)
    except email_verification_service.EmailVerificationError as exc:
        headers = {"Retry-After": str(exc.retry_after)} if exc.retry_after else None
        raise HTTPException(status_code=exc.status_code, detail=str(exc), headers=headers) from exc
    response.headers["Cache-Control"] = "no-store"
    return EmailOtpOut(
        message="Verification code sent to your email",
        expires_at=expires_at,
        dev_code=dev_code,
    )


@router.post("/email/verify-otp", response_model=UserOut)
def verify_email_otp(
    payload: EmailOtpVerify,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    try:
        return email_verification_service.verify_otp(db, current_user, payload.code)
    except email_verification_service.EmailVerificationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@router.post("/password/forgot", response_model=PasswordResetRequestOut, status_code=status.HTTP_202_ACCEPTED)
async def forgot_password(
    payload: PasswordResetRequest,
    request: Request,
    background: BackgroundTasks,
    db: Annotated[Session, Depends(get_db)],
) -> PasswordResetRequestOut:
    key = auth_protection.check_request(request, "password-reset")
    user, token = await asyncio.to_thread(
        password_reset_service.request_reset,
        db,
        email=str(payload.email).lower(),
    )
    auth_protection.record_success(key)
    if user and token:
        background.add_task(
            notifications.send_password_reset_email,
            to=user.email,
            full_name=user.full_name,
            reset_url=password_reset_service.reset_url(token),
            expires_minutes=settings.PASSWORD_RESET_TTL_SECONDS // 60,
        )
    dev_token = (
        token
        if token and not settings.email_notifications_enabled and not settings.is_production
        else None
    )
    return PasswordResetRequestOut(
        message="If that email belongs to a RoadMan account, a reset link is on its way.",
        dev_token=dev_token,
    )


@router.post("/password/reset", response_model=PasswordResetRequestOut)
async def reset_password(
    payload: PasswordResetConfirm,
    request: Request,
    background: BackgroundTasks,
    db: Annotated[Session, Depends(get_db)],
) -> PasswordResetRequestOut:
    key = auth_protection.check_request(request, "password-reset-confirm")
    try:
        user = await asyncio.to_thread(
            password_reset_service.reset_password,
            db,
            token=payload.token,
            new_password=payload.new_password,
        )
    except password_reset_service.PasswordResetError as exc:
        auth_protection.record_failure(key)
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
    auth_protection.record_success(key)
    background.add_task(
        notifications.send_password_changed_email,
        to=user.email,
        full_name=user.full_name,
    )
    return PasswordResetRequestOut(
        message="Password updated. You can now log in with your new password."
    )


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    background: BackgroundTasks,
    db: Annotated[Session, Depends(get_db)],
) -> TokenResponse:
    key = auth_protection.check_request(request, "register")
    try:
        user = await asyncio.to_thread(
            auth_service.register_user,
            db,
            email=str(payload.email).lower(),
            full_name=payload.full_name,
            password=payload.password,
            phone=payload.phone,
            role=payload.role,
            business_name=payload.business_name,
            vendor_category=payload.vendor_category or VendorCategory.FOOD,
        )
    except ValueError as exc:
        auth_protection.record_failure(key)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    auth_protection.record_success(key)
    background.add_task(
        notifications.send_welcome_email,
        to=user.email,
        full_name=user.full_name,
        role=user.role.value,
        business_name=payload.business_name,
    )
    response.headers["Cache-Control"] = "no-store"
    return TokenResponse(
        access_token=create_access_token(str(user.id), user.role.value),
        refresh_token=create_refresh_token(str(user.id), user.role.value),
    )


@router.post("/refresh", response_model=TokenResponse)
def refresh_tokens(
    payload: RefreshRequest,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> TokenResponse:
    try:
        claims = decode_token(payload.refresh_token)
        if claims.get("type") != "refresh":
            raise ValueError("Not a refresh token")
        user_id = uuid.UUID(str(claims.get("sub")))
    except (ValueError, TypeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token"
        ) from exc
    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token"
        )
    response.headers["Cache-Control"] = "no-store"
    return TokenResponse(
        access_token=create_access_token(str(user.id), user.role.value),
        refresh_token=create_refresh_token(str(user.id), user.role.value),
    )


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(
    payload: ChangePasswordRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> Response:
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect"
        )
    current_user.hashed_password = hash_password(payload.new_password)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/login", response_model=TokenResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
) -> TokenResponse:
    key = auth_protection.check_request(request, "login")
    user = await asyncio.to_thread(
        auth_service.authenticate,
        db,
        email=str(payload.email).lower(),
        password=payload.password,
    )
    if not user:
        auth_protection.record_failure(key)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    auth_protection.record_success(key)
    response.headers["Cache-Control"] = "no-store"
    return TokenResponse(
        access_token=create_access_token(str(user.id), user.role.value),
        refresh_token=create_refresh_token(str(user.id), user.role.value),
    )
