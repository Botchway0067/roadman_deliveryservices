"""add multimodal delivery configuration, quotes, and dispatch

Revision ID: c93d7e21a4f0
Revises: b8e4a7c92d10
Create Date: 2026-11-26 15:00:00.000000
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


def _enum(*values: str, name: str) -> sa.Enum:
    # PostgreSQL enums are pre-created in _create_enums(); the variant stops
    # table DDL from emitting a second CREATE TYPE on Postgres.
    return sa.Enum(*values, name=name).with_variant(
        postgresql.ENUM(*values, name=name, create_type=False), "postgresql"
    )


revision = "c93d7e21a4f0"
down_revision = "b8e4a7c92d10"
branch_labels = None
depends_on = None


def _timestamp_columns() -> list[sa.Column]:
    return [
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    ]


def _create_enums() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    for name, values in (
        ("delivery_mode", ("WALK", "CYCLE", "MOTO", "DRIVE")),
        ("delivery_priority", ("ECONOMY", "STANDARD", "EXPRESS", "IMMEDIATE")),
        ("dispatch_status", ("NOT_STARTED", "SEARCHING", "OFFERED", "ASSIGNED", "EXPIRED", "CANCELLED")),
        ("dispatch_wave_status", ("ACTIVE", "COMPLETED", "CANCELLED")),
        ("dispatch_offer_status", ("PENDING", "ACCEPTED", "DECLINED", "EXPIRED", "WITHDRAWN", "CANCELLED")),
        ("partner_mode_status", ("PENDING", "APPROVED", "REJECTED", "SUSPENDED")),
        ("delivery_quote_status", ("ACTIVE", "CONSUMED", "EXPIRED")),
    ):
        sa.Enum(*values, name=name).create(op.get_bind(), checkfirst=True)
    op.execute("ALTER TYPE order_request_status ADD VALUE IF NOT EXISTS 'AWAITING_CONFIRMATION'")


def _drop_enums() -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    for name in (
        "delivery_quote_status",
        "partner_mode_status",
        "dispatch_offer_status",
        "dispatch_wave_status",
        "dispatch_status",
        "delivery_priority",
        "delivery_mode",
    ):
        sa.Enum(name=name).drop(op.get_bind(), checkfirst=True)


def _create_quote_and_config_tables() -> None:
    op.create_table(
        "delivery_mode_configs",
        sa.Column("mode", _enum("WALK", "CYCLE", "MOTO", "DRIVE", name="delivery_mode"), nullable=False),
        sa.Column("label", sa.String(length=80), nullable=False),
        sa.Column("description", sa.String(length=500), nullable=False),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("base_fee_pesewas", sa.Integer(), server_default="0", nullable=False),
        sa.Column("per_km_fee_pesewas", sa.Integer(), server_default="0", nullable=False),
        sa.Column("minimum_fee_pesewas", sa.Integer(), server_default="0", nullable=False),
        sa.Column("partner_share_bps", sa.Integer(), server_default="8000", nullable=False),
        sa.Column("max_distance_km", sa.Float(), nullable=False),
        sa.Column("max_weight_kg", sa.Float(), nullable=False),
        sa.Column("max_item_count", sa.Integer(), nullable=False),
        sa.Column("max_order_value_pesewas", sa.Integer(), nullable=False),
        sa.Column("average_speed_kmh", sa.Float(), nullable=False),
        sa.Column("pickup_buffer_minutes", sa.Integer(), server_default="2", nullable=False),
        sa.Column("allowed_package_sizes", sa.JSON(), server_default=sa.text("'[]'"), nullable=False),
        *_timestamp_columns(),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("mode", name="uq_delivery_mode_configs_mode"),
    )

    op.create_table(
        "dispatch_zones",
        sa.Column("mode_config_id", sa.Uuid(), nullable=False),
        sa.Column("label", sa.String(length=80), nullable=False),
        sa.Column("radius_km", sa.Float(), nullable=False),
        sa.Column("wave_size", sa.Integer(), nullable=False),
        sa.Column("offer_timeout_seconds", sa.Integer(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        *_timestamp_columns(),
        sa.ForeignKeyConstraint(["mode_config_id"], ["delivery_mode_configs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("mode_config_id", "sort_order", name="uq_dispatch_zone_mode_order"),
    )
    with op.batch_alter_table("dispatch_zones", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_dispatch_zones_mode_config_id"), ["mode_config_id"], unique=False)

    op.create_table(
        "dispatch_policies",
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("is_enabled", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("service_fee_pesewas", sa.Integer(), server_default="200", nullable=False),
        sa.Column("location_max_age_seconds", sa.Integer(), server_default="300", nullable=False),
        sa.Column("location_min_interval_seconds", sa.Integer(), server_default="20", nullable=False),
        sa.Column("active_job_limit", sa.Integer(), server_default="1", nullable=False),
        sa.Column("max_dispatch_seconds", sa.Integer(), server_default="900", nullable=False),
        sa.Column("quote_ttl_seconds", sa.Integer(), server_default="300", nullable=False),
        sa.Column("delivery_pin_ttl_seconds", sa.Integer(), server_default="3600", nullable=False),
        sa.Column("ranking_weights", sa.JSON(), server_default=sa.text("'{}'"), nullable=False),
        sa.Column("priority_rules", sa.JSON(), server_default=sa.text("'{}'"), nullable=False),
        sa.Column("recommendation_strategy", sa.String(length=40), server_default="eta_then_price", nullable=False),
        *_timestamp_columns(),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "delivery_quotes",
        sa.Column("customer_id", sa.Uuid(), nullable=False),
        sa.Column("vendor_id", sa.Uuid(), nullable=False),
        sa.Column("mode", _enum("WALK", "CYCLE", "MOTO", "DRIVE", name="delivery_mode"), nullable=False),
        sa.Column("priority", _enum("ECONOMY", "STANDARD", "EXPRESS", "IMMEDIATE", name="delivery_priority"), nullable=False),
        sa.Column("status", _enum("ACTIVE", "CONSUMED", "EXPIRED", name="delivery_quote_status"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("config_version", sa.Integer(), nullable=False),
        sa.Column("policy_version", sa.Integer(), nullable=False),
        sa.Column("fingerprint", sa.String(length=64), nullable=False),
        sa.Column("request_snapshot", sa.JSON(), nullable=False),
        sa.Column("distance_km", sa.Float(), nullable=False),
        sa.Column("pickup_eta_minutes", sa.Integer(), nullable=False),
        sa.Column("delivery_eta_minutes", sa.Integer(), nullable=False),
        sa.Column("delivery_fee_pesewas", sa.Integer(), nullable=False),
        sa.Column("service_fee_pesewas", sa.Integer(), nullable=False),
        sa.Column("partner_compensation_pesewas", sa.Integer(), nullable=False),
        sa.Column("platform_delivery_margin_pesewas", sa.Integer(), nullable=False),
        sa.Column("available_partner_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("limitations", sa.JSON(), server_default=sa.text("'[]'"), nullable=False),
        sa.Column("pricing_breakdown", sa.JSON(), server_default=sa.text("'{}'"), nullable=False),
        *_timestamp_columns(),
        sa.ForeignKeyConstraint(["customer_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["vendor_id"], ["vendors.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("delivery_quotes", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_delivery_quotes_customer_id"), ["customer_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_delivery_quotes_vendor_id"), ["vendor_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_delivery_quotes_expires_at"), ["expires_at"], unique=False)
        batch_op.create_index(batch_op.f("ix_delivery_quotes_fingerprint"), ["fingerprint"], unique=False)
        batch_op.create_index("ix_delivery_quotes_customer_created", ["customer_id", "created_at"], unique=False)
        batch_op.create_index("ix_delivery_quotes_status_expires", ["status", "expires_at"], unique=False)

    op.create_table(
        "partner_modes",
        sa.Column("rider_profile_id", sa.Uuid(), nullable=False),
        sa.Column("mode", _enum("WALK", "CYCLE", "MOTO", "DRIVE", name="delivery_mode"), nullable=False),
        sa.Column("status", _enum("PENDING", "APPROVED", "REJECTED", "SUSPENDED", name="partner_mode_status"), nullable=False),
        sa.Column("max_weight_kg", sa.Float(), nullable=False),
        sa.Column("max_item_count", sa.Integer(), nullable=False),
        sa.Column("allowed_package_sizes", sa.JSON(), nullable=False),
        sa.Column("licence_reference", sa.String(length=120), nullable=True),
        sa.Column("insurance_reference", sa.String(length=120), nullable=True),
        sa.Column("vehicle_reference", sa.String(length=120), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reviewed_by_id", sa.Uuid(), nullable=True),
        *_timestamp_columns(),
        sa.ForeignKeyConstraint(["rider_profile_id"], ["rider_profiles.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reviewed_by_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("rider_profile_id", "mode", name="uq_partner_mode_profile_mode"),
    )
    with op.batch_alter_table("partner_modes", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_partner_modes_rider_profile_id"), ["rider_profile_id"], unique=False)


def _add_existing_table_columns() -> None:
    with op.batch_alter_table("vendors", schema=None) as batch_op:
        for name in ("pickup_latitude", "pickup_longitude"):
            batch_op.add_column(sa.Column(name, sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("pickup_landmark", sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column("pickup_instructions", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("building_name", sa.String(length=160), nullable=True))
        batch_op.add_column(sa.Column("building_reference", sa.String(length=80), nullable=True))
        batch_op.add_column(sa.Column("compound_name", sa.String(length=160), nullable=True))
        batch_op.create_index(batch_op.f("ix_vendors_building_reference"), ["building_reference"], unique=False)

    with op.batch_alter_table("products", schema=None) as batch_op:
        batch_op.add_column(sa.Column("weight_kg", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("package_size", sa.String(length=24), nullable=True))
        batch_op.add_column(sa.Column("is_fragile", sa.Boolean(), server_default=sa.false(), nullable=False))

    with op.batch_alter_table("rider_profiles", schema=None) as batch_op:
        batch_op.add_column(sa.Column("active_mode", _enum("WALK", "CYCLE", "MOTO", "DRIVE", name="delivery_mode"), nullable=True))
        batch_op.add_column(sa.Column("building_reference", sa.String(length=80), nullable=True))
        batch_op.add_column(sa.Column("compound_name", sa.String(length=160), nullable=True))
        batch_op.create_index(batch_op.f("ix_rider_profiles_building_reference"), ["building_reference"], unique=False)

    destination_columns = (
        ("building_name", sa.String(length=160)),
        ("building_reference", sa.String(length=80)),
        ("compound_name", sa.String(length=160)),
        ("unit_number", sa.String(length=40)),
        ("floor", sa.String(length=40)),
        ("entrance", sa.String(length=120)),
        ("destination_landmark", sa.String(length=255)),
        ("location_confirmed_at", sa.DateTime(timezone=True)),
    )
    quote_columns = (
        ("quote_id", sa.Uuid()),
        ("delivery_mode", _enum("WALK", "CYCLE", "MOTO", "DRIVE", name="delivery_mode")),
        ("delivery_priority", _enum("ECONOMY", "STANDARD", "EXPRESS", "IMMEDIATE", name="delivery_priority")),
    )

    with op.batch_alter_table("orders", schema=None) as batch_op:
        for name, column_type in (*destination_columns, *quote_columns):
            batch_op.add_column(sa.Column(name, column_type, nullable=True))
        batch_op.add_column(sa.Column("dispatch_status", _enum("NOT_STARTED", "SEARCHING", "OFFERED", "ASSIGNED", "EXPIRED", "CANCELLED", name="dispatch_status"), server_default="NOT_STARTED", nullable=False))
        for name in ("dispatch_started_at", "dispatch_expires_at", "assigned_at", "delivered_at", "delivery_pin_expires_at", "delivery_pin_generated_at"):
            batch_op.add_column(sa.Column(name, sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("pickup_address", sa.String(length=500), nullable=True))
        batch_op.add_column(sa.Column("pickup_latitude", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("pickup_longitude", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("pickup_landmark", sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column("pickup_instructions", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("pickup_building_reference", sa.String(length=80), nullable=True))
        batch_op.add_column(sa.Column("total_weight_kg", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("package_sizes", sa.JSON(), server_default=sa.text("'[]'"), nullable=False))
        batch_op.add_column(sa.Column("is_fragile", sa.Boolean(), server_default=sa.false(), nullable=False))
        for name in ("pricing_rule_version", "policy_version", "partner_compensation_pesewas", "platform_delivery_margin_pesewas", "estimated_pickup_minutes", "estimated_delivery_minutes"):
            batch_op.add_column(sa.Column(name, sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("delivery_pin_hash", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("delivery_pin_attempts", sa.Integer(), server_default="0", nullable=False))
        batch_op.add_column(sa.Column("delivery_proof_key", sa.String(length=255), nullable=True))
        batch_op.add_column(sa.Column("delivery_proof_uploaded_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("delivery_proof_uploaded_by_id", sa.Uuid(), nullable=True))
        batch_op.create_foreign_key("fk_orders_delivery_proof_uploader", "users", ["delivery_proof_uploaded_by_id"], ["id"])
        batch_op.create_index(batch_op.f("ix_orders_building_reference"), ["building_reference"], unique=False)
        batch_op.create_index(batch_op.f("ix_orders_quote_id"), ["quote_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_orders_delivery_mode"), ["delivery_mode"], unique=False)
        batch_op.create_index(batch_op.f("ix_orders_dispatch_status"), ["dispatch_status"], unique=False)
        batch_op.create_index("ix_orders_dispatch_status_created", ["dispatch_status", "created_at"], unique=False)
        batch_op.create_index(
            "uq_orders_one_active_partner",
            ["rider_id"],
            unique=True,
            sqlite_where=sa.text("rider_id IS NOT NULL AND status IN ('RIDER_ASSIGNED', 'PICKED_UP')"),
            postgresql_where=sa.text("rider_id IS NOT NULL AND status IN ('RIDER_ASSIGNED', 'PICKED_UP')"),
        )
        batch_op.create_foreign_key("fk_orders_quote_id_delivery_quotes", "delivery_quotes", ["quote_id"], ["id"])

    with op.batch_alter_table("order_requests", schema=None) as batch_op:
        for name, column_type in (*destination_columns, *quote_columns):
            batch_op.add_column(sa.Column(name, column_type, nullable=True))
        batch_op.create_index(batch_op.f("ix_order_requests_building_reference"), ["building_reference"], unique=False)
        batch_op.create_foreign_key("fk_order_requests_quote_id_delivery_quotes", "delivery_quotes", ["quote_id"], ["id"])

    with op.batch_alter_table("vendor_request_offers", schema=None) as batch_op:
        batch_op.add_column(sa.Column("quote_id", sa.Uuid(), nullable=True))
        batch_op.create_foreign_key("fk_vendor_request_offers_quote_id_delivery_quotes", "delivery_quotes", ["quote_id"], ["id"])


def _create_dispatch_and_audit_tables() -> None:
    op.create_table(
        "dispatch_waves",
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("mode", _enum("WALK", "CYCLE", "MOTO", "DRIVE", name="delivery_mode"), nullable=False),
        sa.Column("zone_index", sa.Integer(), nullable=False),
        sa.Column("radius_km", sa.Float(), nullable=False),
        sa.Column("status", _enum("ACTIVE", "COMPLETED", "CANCELLED", name="dispatch_wave_status"), nullable=False),
        sa.Column("candidate_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ranking_snapshot", sa.JSON(), server_default=sa.text("'{}'"), nullable=False),
        *_timestamp_columns(),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("order_id", "zone_index", name="uq_dispatch_wave_order_zone"),
    )
    with op.batch_alter_table("dispatch_waves", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_dispatch_waves_order_id"), ["order_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_dispatch_waves_expires_at"), ["expires_at"], unique=False)
        batch_op.create_index("ix_dispatch_waves_status_expires", ["status", "expires_at"], unique=False)

    op.create_table(
        "dispatch_offers",
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("wave_id", sa.Uuid(), nullable=False),
        sa.Column("rider_id", sa.Uuid(), nullable=False),
        sa.Column("mode", _enum("WALK", "CYCLE", "MOTO", "DRIVE", name="delivery_mode"), nullable=False),
        sa.Column("status", _enum("PENDING", "ACCEPTED", "DECLINED", "EXPIRED", "WITHDRAWN", "CANCELLED", name="dispatch_offer_status"), nullable=False),
        sa.Column("partner_compensation_pesewas", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column("factors", sa.JSON(), server_default=sa.text("'{}'"), nullable=False),
        sa.Column("explanation", sa.JSON(), server_default=sa.text("'[]'"), nullable=False),
        *_timestamp_columns(),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["wave_id"], ["dispatch_waves.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["rider_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("order_id", "rider_id", "wave_id", name="uq_dispatch_offer_order_rider_wave"),
    )
    with op.batch_alter_table("dispatch_offers", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_dispatch_offers_order_id"), ["order_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_dispatch_offers_wave_id"), ["wave_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_dispatch_offers_rider_id"), ["rider_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_dispatch_offers_expires_at"), ["expires_at"], unique=False)
        batch_op.create_index("ix_dispatch_offers_status_expires", ["status", "expires_at"], unique=False)
        batch_op.create_index("ix_dispatch_offers_rider_status", ["rider_id", "status"], unique=False)

    op.create_table(
        "admin_audit_logs",
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("action", sa.String(length=80), nullable=False),
        sa.Column("entity_type", sa.String(length=80), nullable=False),
        sa.Column("entity_id", sa.String(length=120), nullable=False),
        sa.Column("details", sa.JSON(), server_default=sa.text("'{}'"), nullable=False),
        *_timestamp_columns(),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("admin_audit_logs", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_admin_audit_logs_actor_id"), ["actor_id"], unique=False)
        batch_op.create_index("ix_admin_audit_logs_actor_created", ["actor_id", "created_at"], unique=False)
        batch_op.create_index("ix_admin_audit_logs_entity", ["entity_type", "entity_id"], unique=False)


def _seed_configuration() -> None:
    now = datetime.now(timezone.utc)
    mode_rows = [
        {
            "id": uuid.uuid4(), "mode": "WALK", "label": "Roadman Walk", "description": "Low-impact delivery for nearby essentials and light packages.",
            "base_fee_pesewas": 600, "per_km_fee_pesewas": 180, "minimum_fee_pesewas": 1000, "partner_share_bps": 8200,
            "max_distance_km": 3.0, "max_weight_kg": 10.0, "max_item_count": 8, "max_order_value_pesewas": 150_000,
            "average_speed_kmh": 4.5, "pickup_buffer_minutes": 1, "allowed_package_sizes": ["small", "medium"],
            "created_at": now, "updated_at": now,
        },
        {
            "id": uuid.uuid4(), "mode": "CYCLE", "label": "Roadman Cycle", "description": "Efficient neighbourhood delivery with no fuel emissions.",
            "base_fee_pesewas": 800, "per_km_fee_pesewas": 160, "minimum_fee_pesewas": 1200, "partner_share_bps": 8000,
            "max_distance_km": 7.0, "max_weight_kg": 20.0, "max_item_count": 12, "max_order_value_pesewas": 300_000,
            "average_speed_kmh": 14.0, "pickup_buffer_minutes": 1, "allowed_package_sizes": ["small", "medium", "large"],
            "created_at": now, "updated_at": now,
        },
        {
            "id": uuid.uuid4(), "mode": "MOTO", "label": "Roadman Moto", "description": "Fast city delivery for everyday parcels and moderate loads.",
            "base_fee_pesewas": 1000, "per_km_fee_pesewas": 140, "minimum_fee_pesewas": 1500, "partner_share_bps": 7800,
            "max_distance_km": 12.0, "max_weight_kg": 25.0, "max_item_count": 20, "max_order_value_pesewas": 600_000,
            "average_speed_kmh": 22.0, "pickup_buffer_minutes": 2, "allowed_package_sizes": ["small", "medium", "large"],
            "created_at": now, "updated_at": now,
        },
        {
            "id": uuid.uuid4(), "mode": "DRIVE", "label": "Roadman Drive", "description": "Comfortable transport for bulky, fragile, and higher-value orders.",
            "base_fee_pesewas": 1800, "per_km_fee_pesewas": 220, "minimum_fee_pesewas": 2500, "partner_share_bps": 7500,
            "max_distance_km": 20.0, "max_weight_kg": 150.0, "max_item_count": 50, "max_order_value_pesewas": 2_000_000,
            "average_speed_kmh": 28.0, "pickup_buffer_minutes": 4, "allowed_package_sizes": ["small", "medium", "large", "extra_large"],
            "created_at": now, "updated_at": now,
        },
    ]
    mode_table = sa.table(
        "delivery_mode_configs",
        sa.column("id", sa.Uuid()), sa.column("mode", _enum("WALK", "CYCLE", "MOTO", "DRIVE", name="delivery_mode")), sa.column("label", sa.String()),
        sa.column("description", sa.String()), sa.column("version", sa.Integer()), sa.column("is_active", sa.Boolean()),
        sa.column("base_fee_pesewas", sa.Integer()), sa.column("per_km_fee_pesewas", sa.Integer()),
        sa.column("minimum_fee_pesewas", sa.Integer()), sa.column("partner_share_bps", sa.Integer()),
        sa.column("max_distance_km", sa.Float()), sa.column("max_weight_kg", sa.Float()), sa.column("max_item_count", sa.Integer()),
        sa.column("max_order_value_pesewas", sa.Integer()), sa.column("average_speed_kmh", sa.Float()),
        sa.column("pickup_buffer_minutes", sa.Integer()), sa.column("allowed_package_sizes", sa.JSON()),
        sa.column("created_at", sa.DateTime()), sa.column("updated_at", sa.DateTime()),
    )
    for row in mode_rows:
        row.setdefault("version", 1)
        row.setdefault("is_active", True)
    op.bulk_insert(mode_table, mode_rows)

    zone_table = sa.table(
        "dispatch_zones",
        sa.column("id", sa.Uuid()), sa.column("mode_config_id", sa.Uuid()), sa.column("label", sa.String()),
        sa.column("radius_km", sa.Float()), sa.column("wave_size", sa.Integer()), sa.column("offer_timeout_seconds", sa.Integer()),
        sa.column("sort_order", sa.Integer()), sa.column("created_at", sa.DateTime()), sa.column("updated_at", sa.DateTime()),
    )
    zone_settings = {
        "WALK": ((0.75, 3, 45), (2.0, 5, 60), (3.0, 6, 90)),
        "CYCLE": ((1.5, 3, 45), (4.0, 5, 60), (7.0, 7, 90)),
        "MOTO": ((2.0, 4, 35), (6.0, 6, 45), (12.0, 8, 60)),
        "DRIVE": ((3.0, 4, 40), (10.0, 6, 55), (20.0, 8, 75)),
    }
    zones = []
    for mode in mode_rows:
        for index, (radius, wave_size, timeout) in enumerate(zone_settings[mode["mode"]]):
            zones.append({
                "id": uuid.uuid4(), "mode_config_id": mode["id"], "label": f"Zone {index + 1} · {radius:g} km",
                "radius_km": radius, "wave_size": wave_size, "offer_timeout_seconds": timeout,
                "sort_order": index, "created_at": now, "updated_at": now,
            })
    op.bulk_insert(zone_table, zones)

    policy_table = sa.table(
        "dispatch_policies",
        sa.column("id", sa.Uuid()), sa.column("version", sa.Integer()), sa.column("is_enabled", sa.Boolean()),
        sa.column("service_fee_pesewas", sa.Integer()), sa.column("location_max_age_seconds", sa.Integer()),
        sa.column("location_min_interval_seconds", sa.Integer()), sa.column("active_job_limit", sa.Integer()),
        sa.column("max_dispatch_seconds", sa.Integer()), sa.column("quote_ttl_seconds", sa.Integer()),
        sa.column("delivery_pin_ttl_seconds", sa.Integer()), sa.column("ranking_weights", sa.JSON()),
        sa.column("priority_rules", sa.JSON()), sa.column("recommendation_strategy", sa.String()),
        sa.column("created_at", sa.DateTime()), sa.column("updated_at", sa.DateTime()),
    )
    op.bulk_insert(policy_table, [{
        "id": uuid.uuid4(), "version": 1, "is_enabled": True, "service_fee_pesewas": 200,
        "location_max_age_seconds": 300, "location_min_interval_seconds": 20, "active_job_limit": 1,
        "max_dispatch_seconds": 900, "quote_ttl_seconds": 300, "delivery_pin_ttl_seconds": 3600,
        "ranking_weights": {"proximity": 0.4, "same_building": 0.25, "response_rate": 0.15, "acceptance_rate": 0.1, "location_freshness": 0.1},
        "priority_rules": {
            "ECONOMY": {"fee_multiplier": 0.9, "eta_extra_minutes": 15, "dispatch_timeout_multiplier": 1.25},
            "STANDARD": {"fee_multiplier": 1.0, "eta_extra_minutes": 0, "dispatch_timeout_multiplier": 1.0},
            "EXPRESS": {"fee_multiplier": 1.25, "eta_extra_minutes": -10, "dispatch_timeout_multiplier": 0.8},
            "IMMEDIATE": {"fee_multiplier": 1.5, "eta_extra_minutes": -20, "dispatch_timeout_multiplier": 0.65},
        },
        "recommendation_strategy": "eta_then_price", "created_at": now, "updated_at": now,
    }])


def upgrade() -> None:
    _create_enums()
    _create_quote_and_config_tables()
    _add_existing_table_columns()
    _create_dispatch_and_audit_tables()
    _seed_configuration()


def downgrade() -> None:
    for table_name in ("admin_audit_logs", "dispatch_offers", "dispatch_waves"):
        op.drop_table(table_name)
    with op.batch_alter_table("vendor_request_offers", schema=None) as batch_op:
        batch_op.drop_constraint("fk_vendor_request_offers_quote_id_delivery_quotes", type_="foreignkey")
        batch_op.drop_column("quote_id")
    with op.batch_alter_table("order_requests", schema=None) as batch_op:
        batch_op.drop_constraint("fk_order_requests_quote_id_delivery_quotes", type_="foreignkey")
        batch_op.drop_index(batch_op.f("ix_order_requests_building_reference"))
        for name in ("delivery_priority", "delivery_mode", "quote_id", "location_confirmed_at", "destination_landmark", "entrance", "floor", "unit_number", "compound_name", "building_reference", "building_name"):
            batch_op.drop_column(name)
    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.drop_constraint("fk_orders_quote_id_delivery_quotes", type_="foreignkey")
        batch_op.drop_constraint("fk_orders_delivery_proof_uploader", type_="foreignkey")
        for index_name in ("ix_orders_dispatch_status_created", "ix_orders_dispatch_status", "ix_orders_delivery_mode", "ix_orders_quote_id", "ix_orders_building_reference", "uq_orders_one_active_partner"):
            batch_op.drop_index(index_name)
        for name in ("delivery_pin_attempts", "delivery_pin_hash", "estimated_delivery_minutes", "estimated_pickup_minutes", "platform_delivery_margin_pesewas", "partner_compensation_pesewas", "policy_version", "pricing_rule_version", "is_fragile", "package_sizes", "total_weight_kg", "pickup_building_reference", "pickup_instructions", "pickup_landmark", "pickup_longitude", "pickup_latitude", "pickup_address", "delivered_at", "assigned_at", "dispatch_expires_at", "dispatch_started_at", "dispatch_status", "delivery_priority", "delivery_mode", "quote_id", "location_confirmed_at", "destination_landmark", "entrance", "floor", "unit_number", "compound_name", "building_reference", "building_name", "delivery_pin_generated_at", "delivery_pin_expires_at", "delivery_proof_uploaded_by_id", "delivery_proof_uploaded_at", "delivery_proof_key"):
            batch_op.drop_column(name)
    for table_name in ("partner_modes", "delivery_quotes", "dispatch_policies", "dispatch_zones", "delivery_mode_configs"):
        op.drop_table(table_name)
    with op.batch_alter_table("rider_profiles", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_rider_profiles_building_reference"))
        for name in ("compound_name", "building_reference", "active_mode"):
            batch_op.drop_column(name)
    with op.batch_alter_table("products", schema=None) as batch_op:
        for name in ("is_fragile", "package_size", "weight_kg"):
            batch_op.drop_column(name)
    with op.batch_alter_table("vendors", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_vendors_building_reference"))
        for name in ("compound_name", "building_reference", "building_name", "pickup_instructions", "pickup_landmark", "pickup_longitude", "pickup_latitude"):
            batch_op.drop_column(name)
    _drop_enums()
