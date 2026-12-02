from __future__ import annotations

import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.core.auth_protection import auth_protection
from app.core.deps import get_current_user
from app.core.security import create_access_token, create_refresh_token
from app.db.session import get_db
from app.models.enums import VendorCategory
from app.models.user import User
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse
from app.schemas.user import UserOut
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/me", response_model=UserOut)
def get_me(current_user: Annotated[User, Depends(get_current_user)]) -> User:
    return current_user


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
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
    response.headers["Cache-Control"] = "no-store"
    return TokenResponse(
        access_token=create_access_token(str(user.id), user.role.value),
        refresh_token=create_refresh_token(str(user.id), user.role.value),
    )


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
