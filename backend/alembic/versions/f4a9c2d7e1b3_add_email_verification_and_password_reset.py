"""add email verification and password reset

Revision ID: f4a9c2d7e1b3
Revises: b2e4f6a8c0d1
Create Date: 2026-12-24 12:00:00.000000
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "f4a9c2d7e1b3"
down_revision = "b2e4f6a8c0d1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("email_otp_hash", sa.String(length=128), nullable=True))
    op.add_column(
        "users", sa.Column("email_otp_expires_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "users",
        sa.Column("email_otp_attempts", sa.Integer(), server_default="0", nullable=False),
    )
    op.add_column(
        "users", sa.Column("email_otp_sent_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "users", sa.Column("application_submitted_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "users", sa.Column("password_reset_token_hash", sa.String(length=128), nullable=True)
    )
    op.add_column(
        "users",
        sa.Column("password_reset_expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column("password_reset_sent_at", sa.DateTime(timezone=True), nullable=True),
    )

    # Grandfather existing accounts so enabling REQUIRE_EMAIL_VERIFICATION does
    # not lock out users who already verified a phone or were created earlier.
    op.execute(
        "UPDATE users SET email_verified_at = COALESCE(phone_verified_at, created_at) "
        "WHERE email_verified_at IS NULL"
    )


def downgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("password_reset_sent_at")
        batch_op.drop_column("password_reset_expires_at")
        batch_op.drop_column("password_reset_token_hash")
        batch_op.drop_column("application_submitted_at")
        batch_op.drop_column("email_otp_sent_at")
        batch_op.drop_column("email_otp_attempts")
        batch_op.drop_column("email_otp_expires_at")
        batch_op.drop_column("email_otp_hash")
        batch_op.drop_column("email_verified_at")
