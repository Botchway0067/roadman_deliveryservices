from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, Index, Integer, JSON, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin
from app.models.enums import (
    DeliveryMode,
    DeliveryPriority,
    DeliveryQuoteStatus,
    DispatchOfferStatus,
    DispatchWaveStatus,
    PartnerModeStatus,
)


class DeliveryModeConfig(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "delivery_mode_configs"

    mode: Mapped[DeliveryMode] = mapped_column(
        Enum(DeliveryMode, name="delivery_mode"), unique=True, nullable=False
    )
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str] = mapped_column(String(500), nullable=False)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    base_fee_pesewas: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    per_km_fee_pesewas: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    minimum_fee_pesewas: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    partner_share_bps: Mapped[int] = mapped_column(Integer, default=8000, nullable=False)
    max_distance_km: Mapped[float] = mapped_column(Float, nullable=False)
    max_weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    max_item_count: Mapped[int] = mapped_column(Integer, nullable=False)
    max_order_value_pesewas: Mapped[int] = mapped_column(Integer, nullable=False)
    average_speed_kmh: Mapped[float] = mapped_column(Float, nullable=False)
    pickup_buffer_minutes: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    allowed_package_sizes: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)

    zones = relationship("DispatchZone", back_populates="mode_config", cascade="all, delete-orphan")


class DispatchPolicy(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "dispatch_policies"

    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    service_fee_pesewas: Mapped[int] = mapped_column(Integer, default=200, nullable=False)
    location_max_age_seconds: Mapped[int] = mapped_column(Integer, default=300, nullable=False)
    location_min_interval_seconds: Mapped[int] = mapped_column(Integer, default=20, nullable=False)
    active_job_limit: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    max_dispatch_seconds: Mapped[int] = mapped_column(Integer, default=900, nullable=False)
    quote_ttl_seconds: Mapped[int] = mapped_column(Integer, default=300, nullable=False)
    delivery_pin_ttl_seconds: Mapped[int] = mapped_column(Integer, default=3600, nullable=False)
    ranking_weights: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    priority_rules: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    recommendation_strategy: Mapped[str] = mapped_column(String(40), default="eta_then_price", nullable=False)


class DispatchZone(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "dispatch_zones"
    __table_args__ = (
        UniqueConstraint("mode_config_id", "sort_order", name="uq_dispatch_zone_mode_order"),
    )

    mode_config_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("delivery_mode_configs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    radius_km: Mapped[float] = mapped_column(Float, nullable=False)
    wave_size: Mapped[int] = mapped_column(Integer, nullable=False)
    offer_timeout_seconds: Mapped[int] = mapped_column(Integer, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False)

    mode_config = relationship("DeliveryModeConfig", back_populates="zones")


class PartnerMode(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "partner_modes"
    __table_args__ = (
        UniqueConstraint("rider_profile_id", "mode", name="uq_partner_mode_profile_mode"),
    )

    rider_profile_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("rider_profiles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    mode: Mapped[DeliveryMode] = mapped_column(Enum(DeliveryMode, name="delivery_mode"), nullable=False)
    status: Mapped[PartnerModeStatus] = mapped_column(
        Enum(PartnerModeStatus, name="partner_mode_status"), default=PartnerModeStatus.PENDING, nullable=False
    )
    max_weight_kg: Mapped[float] = mapped_column(Float, nullable=False)
    max_item_count: Mapped[int] = mapped_column(Integer, nullable=False)
    allowed_package_sizes: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    licence_reference: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    insurance_reference: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    vehicle_reference: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    review_note: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    reviewed_by_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )

    rider_profile = relationship("RiderProfile")


class DeliveryQuote(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "delivery_quotes"
    __table_args__ = (
        Index("ix_delivery_quotes_customer_created", "customer_id", "created_at"),
        Index("ix_delivery_quotes_status_expires", "status", "expires_at"),
    )

    customer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True
    )
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("vendors.id"), nullable=False, index=True
    )
    mode: Mapped[DeliveryMode] = mapped_column(Enum(DeliveryMode, name="delivery_mode"), nullable=False)
    priority: Mapped[DeliveryPriority] = mapped_column(
        Enum(DeliveryPriority, name="delivery_priority"), nullable=False
    )
    status: Mapped[DeliveryQuoteStatus] = mapped_column(
        Enum(DeliveryQuoteStatus, name="delivery_quote_status"), default=DeliveryQuoteStatus.ACTIVE, nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    consumed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    config_version: Mapped[int] = mapped_column(Integer, nullable=False)
    policy_version: Mapped[int] = mapped_column(Integer, nullable=False)
    fingerprint: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    request_snapshot: Mapped[dict] = mapped_column(JSON, nullable=False)
    distance_km: Mapped[float] = mapped_column(Float, nullable=False)
    pickup_eta_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    delivery_eta_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    delivery_fee_pesewas: Mapped[int] = mapped_column(Integer, nullable=False)
    service_fee_pesewas: Mapped[int] = mapped_column(Integer, nullable=False)
    partner_compensation_pesewas: Mapped[int] = mapped_column(Integer, nullable=False)
    platform_delivery_margin_pesewas: Mapped[int] = mapped_column(Integer, nullable=False)
    available_partner_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    limitations: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    pricing_breakdown: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)

    @property
    def subtotal_pesewas(self) -> int:
        return sum(
            item["unit_price_pesewas"] * item["quantity"]
            for item in self.request_snapshot["items"]
        )

    @property
    def total_pesewas(self) -> int:
        return self.subtotal_pesewas + self.delivery_fee_pesewas + self.service_fee_pesewas


class DispatchWave(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "dispatch_waves"
    __table_args__ = (
        UniqueConstraint("order_id", "zone_index", name="uq_dispatch_wave_order_zone"),
        Index("ix_dispatch_waves_status_expires", "status", "expires_at"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    mode: Mapped[DeliveryMode] = mapped_column(Enum(DeliveryMode, name="delivery_mode"), nullable=False)
    zone_index: Mapped[int] = mapped_column(Integer, nullable=False)
    radius_km: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[DispatchWaveStatus] = mapped_column(
        Enum(DispatchWaveStatus, name="dispatch_wave_status"), default=DispatchWaveStatus.ACTIVE, nullable=False
    )
    candidate_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    ranking_snapshot: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)

    offers = relationship("DispatchOffer", back_populates="wave", cascade="all, delete-orphan")


class DispatchOffer(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "dispatch_offers"
    __table_args__ = (
        UniqueConstraint("order_id", "rider_id", "wave_id", name="uq_dispatch_offer_order_rider_wave"),
        Index("ix_dispatch_offers_status_expires", "status", "expires_at"),
        Index("ix_dispatch_offers_rider_status", "rider_id", "status"),
    )

    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    wave_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("dispatch_waves.id", ondelete="CASCADE"), nullable=False, index=True
    )
    rider_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True
    )
    mode: Mapped[DeliveryMode] = mapped_column(Enum(DeliveryMode, name="delivery_mode"), nullable=False)
    status: Mapped[DispatchOfferStatus] = mapped_column(
        Enum(DispatchOfferStatus, name="dispatch_offer_status"), default=DispatchOfferStatus.PENDING, nullable=False
    )
    partner_compensation_pesewas: Mapped[int] = mapped_column(Integer, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    responded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    score: Mapped[float] = mapped_column(Float, nullable=False)
    factors: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    explanation: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)

    wave = relationship("DispatchWave", back_populates="offers")
    rider = relationship("User")


class AdminAuditLog(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "admin_audit_logs"
    __table_args__ = (
        Index("ix_admin_audit_logs_actor_created", "actor_id", "created_at"),
        Index("ix_admin_audit_logs_entity", "entity_type", "entity_id"),
    )

    actor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True
    )
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(80), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(120), nullable=False)
    details: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)

    actor = relationship("User")
