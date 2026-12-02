from __future__ import annotations

import uuid
from typing import Optional

from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, Index, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin
from app.models.enums import DeliveryMode


class RiderProfile(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "rider_profiles"
    __table_args__ = (
        Index("ix_rider_profiles_coordinates", "latitude", "longitude"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), unique=True, nullable=False, index=True
    )
    vehicle_type: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    plate_number: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    active_mode: Mapped[Optional[DeliveryMode]] = mapped_column(
        Enum(DeliveryMode, name="delivery_mode"), nullable=True
    )
    building_reference: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    compound_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    is_available: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    location_updated_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )