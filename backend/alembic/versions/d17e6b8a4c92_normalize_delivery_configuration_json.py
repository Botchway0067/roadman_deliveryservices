"""normalize delivery configuration JSON values

Revision ID: d17e6b8a4c92
Revises: c93d7e21a4f0
Create Date: 2026-11-26 22:00:00.000000
"""
from __future__ import annotations

import json

from alembic import op
import sqlalchemy as sa


revision = "d17e6b8a4c92"
down_revision = "c93d7e21a4f0"
branch_labels = None
depends_on = None


def _normalize_json_columns(table_name: str, columns: tuple[str, ...]) -> None:
    table = sa.table(
        table_name,
        sa.column("id", sa.Uuid()),
        *(sa.column(column, sa.JSON()) for column in columns),
    )
    bind = op.get_bind()
    for row in bind.execute(sa.select(table)).mappings():
        updates = {
            column: json.loads(row[column])
            for column in columns
            if isinstance(row[column], str)
        }
        if updates:
            bind.execute(
                table.update().where(table.c.id == row["id"]).values(**updates)
            )


def upgrade() -> None:
    _normalize_json_columns(
        "delivery_mode_configs",
        ("allowed_package_sizes",),
    )
    _normalize_json_columns(
        "dispatch_policies",
        ("ranking_weights", "priority_rules"),
    )


def downgrade() -> None:
    pass
