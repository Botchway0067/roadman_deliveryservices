from __future__ import annotations

import uuid
from decimal import Decimal
from typing import Optional

from sqlalchemy import Boolean, Float, ForeignKey, Numeric, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin
from app.models.enums import VendorCategory, VendorVerificationStatus


class Vendor(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "vendors"

    owner_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    category: Mapped[str] = mapped_column(
        String(32), default=VendorCategory.FOOD.value, server_default=VendorCategory.FOOD.value,
        nullable=False, index=True,
    )
    slug: Mapped[str] = mapped_column(String(140), unique=True, index=True, nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    image_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    address: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    pickup_latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    pickup_longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    pickup_landmark: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    pickup_instructions: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    building_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    building_reference: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    compound_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)

    commission_rate: Mapped[Decimal] = mapped_column(
        Numeric(5, 4), default=Decimal("0.1500"), nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    verification_status: Mapped[str] = mapped_column(
        String(20), default=VendorVerificationStatus.PENDING.value,
        server_default=VendorVerificationStatus.PENDING.value, nullable=False,
    )
    verification_note: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)

    products = relationship("Product", back_populates="vendor", cascade="all, delete-orphan")
    owner = relationship("User")