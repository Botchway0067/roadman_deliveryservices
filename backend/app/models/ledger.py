from __future__ import annotations

import uuid
from typing import Optional

from sqlalchemy import Enum, ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDMixin
from app.models.enums import LedgerAccountType


class LedgerEntry(UUIDMixin, TimestampMixin, Base):
    """
    Immutable money movements. Never UPDATE or DELETE a row here.
    Corrections must be new rows (reversals / adjustments).
    All amounts in pesewas.
    """

    __tablename__ = "ledger_entries"

    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("orders.id"), nullable=False, index=True
    )
    account: Mapped[LedgerAccountType] = mapped_column(
        Enum(LedgerAccountType, name="ledger_account_type"), nullable=False, index=True
    )
    # positive = money in, negative = money out
    amount_pesewas: Mapped[int] = mapped_column(Integer, nullable=False)
    description: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    reference: Mapped[Optional[str]] = mapped_column(String(120), nullable=True, index=True)