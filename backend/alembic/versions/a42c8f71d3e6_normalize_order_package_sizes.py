"""normalize legacy order package size JSON values

Revision ID: a42c8f71d3e6
Revises: d17e6b8a4c92
Create Date: 2026-11-26 23:00:00.000000
"""
from __future__ import annotations

import json
import uuid

from alembic import op
import sqlalchemy as sa


revision = "a42c8f71d3e6"
down_revision = "d17e6b8a4c92"
branch_labels = None
depends_on = None


def _package_sizes(value) -> list[str] | None:
    if not isinstance(value, str):
        return None
    candidate = value.strip()
    for _ in range(3):
        if len(candidate) >= 2 and candidate[0] == candidate[-1] == "'":
            candidate = candidate[1:-1]
        try:
            decoded = json.loads(candidate)
        except json.JSONDecodeError:
            return None
        if isinstance(decoded, str):
            candidate = decoded
            continue
        if isinstance(decoded, list) and all(isinstance(item, str) for item in decoded):
            return decoded
        return None
    return None


def upgrade() -> None:
    orders = sa.table(
        "orders",
        sa.column("id", sa.Uuid()),
        sa.column("package_sizes", sa.JSON()),
    )
    bind = op.get_bind()
    for row in bind.execute(sa.text("SELECT id, package_sizes FROM orders")).mappings():
        normalized = _package_sizes(row["package_sizes"])
        if normalized is None:
            continue
        order_id = row["id"] if isinstance(row["id"], uuid.UUID) else uuid.UUID(row["id"])
        bind.execute(
            orders.update().where(orders.c.id == order_id).values(package_sizes=normalized)
        )


def downgrade() -> None:
    pass
