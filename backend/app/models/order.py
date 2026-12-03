from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, Enum, Float, ForeignKey, Index, Integer, JSON, String, Text, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin
from app.models.enums import DeliveryMode, DeliveryPriority, DispatchStatus, OrderStatus, PaymentMethod


class Order(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "orders"
    __table_args__ = (
        Index("ix_orders_delivery_coordinates", "delivery_latitude", "delivery_longitude"),
        Index("ix_orders_dispatch_status_created", "dispatch_status", "created_at"),
        Index(
            "uq_orders_one_active_partner",
            "rider_id",
            unique=True,
            sqlite_where=text("rider_id IS NOT NULL AND status IN ('RIDER_ASSIGNED', 'PICKED_UP')"),
            postgresql_where=text("rider_id IS NOT NULL AND status IN ('RIDER_ASSIGNED', 'PICKED_UP')"),
        ),
    )

    customer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True
    )
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("vendors.id"), nullable=False, index=True
    )
    rider_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True, index=True
    )

    status: Mapped[OrderStatus] = mapped_column(
        Enum(OrderStatus, name="order_status"), default=OrderStatus.PLACED, nullable=False, index=True
    )
    payment_method: Mapped[PaymentMethod] = mapped_column(
        Enum(PaymentMethod, name="payment_method"),
        default=PaymentMethod.CASH,
        server_default=PaymentMethod.CASH.name,
        nullable=False,
    )

    # all money in pesewas
    subtotal_pesewas: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    delivery_fee_pesewas: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    service_fee_pesewas: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_pesewas: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    delivery_address: Mapped[str] = mapped_column(String(500), nullable=False)
    delivery_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    delivery_pin: Mapped[Optional[str]] = mapped_column(String(6), nullable=True)
    delivery_latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    delivery_longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    building_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    building_reference: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    compound_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    unit_number: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    floor: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    entrance: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    destination_landmark: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    location_confirmed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    quote_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("delivery_quotes.id"), nullable=True, index=True
    )
    delivery_mode: Mapped[Optional[DeliveryMode]] = mapped_column(
        Enum(DeliveryMode, name="delivery_mode"), nullable=True, index=True
    )
    delivery_priority: Mapped[Optional[DeliveryPriority]] = mapped_column(
        Enum(DeliveryPriority, name="delivery_priority"), nullable=True
    )
    dispatch_status: Mapped[DispatchStatus] = mapped_column(
        Enum(DispatchStatus, name="dispatch_status"),
        default=DispatchStatus.NOT_STARTED,
        server_default=DispatchStatus.NOT_STARTED.name,
        nullable=False,
        index=True,
    )
    dispatch_started_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    dispatch_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    assigned_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    delivered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    pickup_address: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    pickup_latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    pickup_longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    pickup_landmark: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    pickup_instructions: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pickup_building_reference: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)

    total_weight_kg: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    package_sizes: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    is_fragile: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    pricing_rule_version: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    policy_version: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    partner_compensation_pesewas: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    platform_delivery_margin_pesewas: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    estimated_pickup_minutes: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    estimated_delivery_minutes: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)

    delivery_pin_hash: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    delivery_pin_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    delivery_pin_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    delivery_pin_generated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    delivery_proof_key: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    delivery_proof_uploaded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    delivery_proof_uploaded_by_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )

    items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")
    vendor = relationship("Vendor")
    customer = relationship("User", foreign_keys=[customer_id])
    status_history = relationship(
        "OrderStatusHistory", back_populates="order", cascade="all, delete-orphan",
        order_by="OrderStatusHistory.created_at",
    )


class OrderItem(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "order_items"

    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id"), nullable=False
    )
    product_name: Mapped[str] = mapped_column(String(140), nullable=False)  # snapshot
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price_pesewas: Mapped[int] = mapped_column(Integer, nullable=False)
    line_total_pesewas: Mapped[int] = mapped_column(Integer, nullable=False)

    order = relationship("Order", back_populates="items")


class OrderStatusHistory(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "order_status_history"

    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[OrderStatus] = mapped_column(
        Enum(OrderStatus, name="order_status_history_status"), nullable=False
    )
    note: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    actor_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )

    order = relationship("Order", back_populates="status_history")