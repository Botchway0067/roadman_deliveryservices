from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import (
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin
from app.models.enums import DeliveryMode, DeliveryPriority, OrderRequestStatus, RequestOfferStatus


class OrderRequest(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "order_requests"

    customer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True
    )
    source_product_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id", ondelete="SET NULL"), nullable=True
    )
    vendor_category: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    item_name: Mapped[str] = mapped_column(String(140), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    delivery_address: Mapped[str] = mapped_column(String(500), nullable=False)
    delivery_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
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
        UUID(as_uuid=True), ForeignKey("delivery_quotes.id"), nullable=True
    )
    delivery_mode: Mapped[Optional[DeliveryMode]] = mapped_column(
        Enum(DeliveryMode, name="delivery_mode"), nullable=True
    )
    delivery_priority: Mapped[Optional[DeliveryPriority]] = mapped_column(
        Enum(DeliveryPriority, name="delivery_priority"), nullable=True
    )
    status: Mapped[OrderRequestStatus] = mapped_column(
        Enum(OrderRequestStatus, name="order_request_status"),
        default=OrderRequestStatus.OPEN,
        nullable=False,
        index=True,
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    order_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("orders.id", ondelete="SET NULL"), nullable=True
    )

    offers = relationship(
        "VendorRequestOffer", back_populates="request", cascade="all, delete-orphan"
    )
    quote = relationship("DeliveryQuote")

    @property
    def accepted_offer(self) -> Optional["VendorRequestOffer"]:
        return next((offer for offer in self.offers if offer.status == RequestOfferStatus.ACCEPTED), None)

    @property
    def accepted_offer_id(self) -> Optional[uuid.UUID]:
        offer = self.accepted_offer
        return offer.id if offer else None

    @property
    def final_quote(self):
        offer = self.accepted_offer
        return offer.quote if offer else None

    @property
    def offer_count(self) -> int:
        return len(self.offers)


class VendorRequestOffer(UUIDMixin, TimestampMixin, Base):
    __tablename__ = "vendor_request_offers"
    __table_args__ = (
        UniqueConstraint("request_id", "vendor_id", name="uq_vendor_request_offer"),
    )

    request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("order_requests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("vendors.id", ondelete="CASCADE"), nullable=False, index=True
    )
    quote_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("delivery_quotes.id"), nullable=True
    )
    status: Mapped[RequestOfferStatus] = mapped_column(
        Enum(RequestOfferStatus, name="request_offer_status"),
        default=RequestOfferStatus.OFFERED,
        nullable=False,
        index=True,
    )
    responded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    response_note: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    request = relationship("OrderRequest", back_populates="offers")
    vendor = relationship("Vendor")
    quote = relationship("DeliveryQuote")

    @property
    def vendor_name(self) -> str:
        return self.vendor.name
