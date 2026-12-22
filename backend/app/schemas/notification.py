from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator


EXPO_TOKEN_PATTERN = re.compile(r"^Expo(nent)?PushToken\[[^\]\s]+\]$")


class DeviceTokenRegister(BaseModel):
    token: str = Field(min_length=10, max_length=255)
    platform: Literal["ios", "android", "web"] = "android"

    @field_validator("token")
    @classmethod
    def validate_expo_token(cls, value: str) -> str:
        cleaned = value.strip()
        if not EXPO_TOKEN_PATTERN.match(cleaned):
            raise ValueError("Expected an Expo push token")
        return cleaned


class DeviceTokenUnregister(BaseModel):
    token: str = Field(min_length=10, max_length=255)

    @field_validator("token")
    @classmethod
    def strip_token(cls, value: str) -> str:
        return value.strip()


class DeviceTokenOut(BaseModel):
    token: str
    platform: str
    is_active: bool
    last_seen_at: datetime | None = None

    model_config = {"from_attributes": True}
