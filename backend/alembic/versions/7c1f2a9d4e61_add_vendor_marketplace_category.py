"""add vendor marketplace category

Revision ID: 7c1f2a9d4e61
Revises: eb2264cdfff5
Create Date: 2026-11-25 13:20:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = "7c1f2a9d4e61"
down_revision = "eb2264cdfff5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("vendors", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("category", sa.String(length=32), server_default="food", nullable=False)
        )
        batch_op.create_index(batch_op.f("ix_vendors_category"), ["category"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("vendors", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_vendors_category"))
        batch_op.drop_column("category")
