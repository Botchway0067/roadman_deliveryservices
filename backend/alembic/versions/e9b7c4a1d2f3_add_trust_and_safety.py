"""add trust and safety verification

Revision ID: e9b7c4a1d2f3
Revises: f5c1a7d92e30
Create Date: 2026-12-03 18:30:00.000000
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "e9b7c4a1d2f3"
down_revision = "f5c1a7d92e30"
branch_labels = None
depends_on = None


def _uuid_type() -> sa.types.TypeEngine:
    return sa.Uuid(as_uuid=True).with_variant(postgresql.UUID(as_uuid=True), "postgresql")


def upgrade() -> None:
    op.add_column("users", sa.Column("phone_verified_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("phone_otp_hash", sa.String(128), nullable=True))
    op.add_column("users", sa.Column("phone_otp_expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "users",
        sa.Column("phone_otp_attempts", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column("users", sa.Column("phone_otp_sent_at", sa.DateTime(timezone=True), nullable=True))

    op.add_column(
        "vendors",
        sa.Column("verification_status", sa.String(20), nullable=False, server_default="pending"),
    )
    op.add_column("vendors", sa.Column("verification_note", sa.String(500), nullable=True))
    op.execute("UPDATE vendors SET verification_status = 'approved' WHERE is_verified IS TRUE")
    op.create_index("ix_vendors_verification_status", "vendors", ["verification_status"])

    op.add_column("partner_modes", sa.Column("review_note", sa.String(500), nullable=True))

    op.create_table(
        "verification_documents",
        sa.Column("id", _uuid_type(), primary_key=True, nullable=False),
        sa.Column("user_id", _uuid_type(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("kind", sa.String(40), nullable=False),
        sa.Column("file_key", sa.String(255), nullable=False),
        sa.Column("content_type", sa.String(100), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("review_note", sa.String(500), nullable=True),
        sa.Column("reviewed_by_id", _uuid_type(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("user_id", "kind", name="uq_verification_documents_user_kind"),
    )
    op.create_index("ix_verification_documents_user_id", "verification_documents", ["user_id"])
    op.create_index("ix_verification_documents_kind", "verification_documents", ["kind"])
    op.create_index("ix_verification_documents_status", "verification_documents", ["status"])


def downgrade() -> None:
    op.drop_index("ix_verification_documents_status", table_name="verification_documents")
    op.drop_index("ix_verification_documents_kind", table_name="verification_documents")
    op.drop_index("ix_verification_documents_user_id", table_name="verification_documents")
    op.drop_table("verification_documents")

    op.drop_column("partner_modes", "review_note")
    op.drop_index("ix_vendors_verification_status", table_name="vendors")
    op.drop_column("vendors", "verification_note")
    op.drop_column("vendors", "verification_status")

    op.drop_column("users", "phone_otp_sent_at")
    op.drop_column("users", "phone_otp_attempts")
    op.drop_column("users", "phone_otp_expires_at")
    op.drop_column("users", "phone_otp_hash")
    op.drop_column("users", "phone_verified_at")
