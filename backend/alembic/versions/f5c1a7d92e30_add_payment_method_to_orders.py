"""add payment method to orders

Revision ID: f5c1a7d92e30
Revises: a42c8f71d3e6
Create Date: 2026-12-03 16:00:00.000000
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


def _payment_method_enum() -> sa.Enum:
    return sa.Enum("CASH", "MOMO", "CARD", name="payment_method").with_variant(
        postgresql.ENUM("CASH", "MOMO", "CARD", name="payment_method", create_type=False),
        "postgresql",
    )


revision = "f5c1a7d92e30"
down_revision = "a42c8f71d3e6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if op.get_bind().dialect.name == "postgresql":
        sa.Enum("CASH", "MOMO", "CARD", name="payment_method").create(op.get_bind(), checkfirst=True)
    op.add_column(
        "orders",
        sa.Column(
            "payment_method",
            _payment_method_enum(),
            nullable=False,
            server_default="CASH",
        ),
    )


def downgrade() -> None:
    op.drop_column("orders", "payment_method")
    if op.get_bind().dialect.name == "postgresql":
        sa.Enum(name="payment_method").drop(op.get_bind(), checkfirst=True)
