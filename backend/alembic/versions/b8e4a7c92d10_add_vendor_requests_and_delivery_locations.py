"""add vendor requests and delivery locations

Revision ID: b8e4a7c92d10
Revises: 7c1f2a9d4e61
Create Date: 2026-11-26 12:00:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = "b8e4a7c92d10"
down_revision = "7c1f2a9d4e61"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("products", schema=None) as batch_op:
        batch_op.add_column(sa.Column("stock_quantity", sa.Integer(), nullable=True))

    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.add_column(sa.Column("delivery_latitude", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("delivery_longitude", sa.Float(), nullable=True))
        batch_op.create_index(
            "ix_orders_delivery_coordinates",
            ["delivery_latitude", "delivery_longitude"],
            unique=False,
        )

    with op.batch_alter_table("rider_profiles", schema=None) as batch_op:
        batch_op.add_column(sa.Column("latitude", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("longitude", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("location_updated_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.create_index(
            "ix_rider_profiles_coordinates", ["latitude", "longitude"], unique=False
        )

    op.create_table(
        "order_requests",
        sa.Column("customer_id", sa.Uuid(), nullable=False),
        sa.Column("source_product_id", sa.Uuid(), nullable=True),
        sa.Column("vendor_category", sa.String(length=32), nullable=False),
        sa.Column("item_name", sa.String(length=140), nullable=False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("delivery_address", sa.String(length=500), nullable=False),
        sa.Column("delivery_notes", sa.Text(), nullable=True),
        sa.Column("delivery_latitude", sa.Float(), nullable=True),
        sa.Column("delivery_longitude", sa.Float(), nullable=True),
        sa.Column(
            "status",
            sa.Enum("OPEN", "ACCEPTED", "CANCELLED", "EXPIRED", name="order_request_status"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["customer_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["source_product_id"], ["products.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("order_requests", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_order_requests_customer_id"), ["customer_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_order_requests_expires_at"), ["expires_at"], unique=False)
        batch_op.create_index(batch_op.f("ix_order_requests_status"), ["status"], unique=False)
        batch_op.create_index(batch_op.f("ix_order_requests_vendor_category"), ["vendor_category"], unique=False)

    op.create_table(
        "vendor_request_offers",
        sa.Column("request_id", sa.Uuid(), nullable=False),
        sa.Column("vendor_id", sa.Uuid(), nullable=False),
        sa.Column(
            "status",
            sa.Enum("OFFERED", "ACCEPTED", "DECLINED", "CLOSED", name="request_offer_status"),
            nullable=False,
        ),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("response_note", sa.String(length=255), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["request_id"], ["order_requests.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["vendor_id"], ["vendors.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("request_id", "vendor_id", name="uq_vendor_request_offer"),
    )
    with op.batch_alter_table("vendor_request_offers", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_vendor_request_offers_request_id"), ["request_id"], unique=False)
        batch_op.create_index(batch_op.f("ix_vendor_request_offers_status"), ["status"], unique=False)
        batch_op.create_index(batch_op.f("ix_vendor_request_offers_vendor_id"), ["vendor_id"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("vendor_request_offers", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_vendor_request_offers_vendor_id"))
        batch_op.drop_index(batch_op.f("ix_vendor_request_offers_status"))
        batch_op.drop_index(batch_op.f("ix_vendor_request_offers_request_id"))
    op.drop_table("vendor_request_offers")

    with op.batch_alter_table("order_requests", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_order_requests_vendor_category"))
        batch_op.drop_index(batch_op.f("ix_order_requests_status"))
        batch_op.drop_index(batch_op.f("ix_order_requests_expires_at"))
        batch_op.drop_index(batch_op.f("ix_order_requests_customer_id"))
    op.drop_table("order_requests")

    with op.batch_alter_table("rider_profiles", schema=None) as batch_op:
        batch_op.drop_index("ix_rider_profiles_coordinates")
        batch_op.drop_column("location_updated_at")
        batch_op.drop_column("longitude")
        batch_op.drop_column("latitude")

    with op.batch_alter_table("orders", schema=None) as batch_op:
        batch_op.drop_index("ix_orders_delivery_coordinates")
        batch_op.drop_column("delivery_longitude")
        batch_op.drop_column("delivery_latitude")

    with op.batch_alter_table("products", schema=None) as batch_op:
        batch_op.drop_column("stock_quantity")

    if op.get_bind().dialect.name == "postgresql":
        sa.Enum(name="request_offer_status").drop(op.get_bind(), checkfirst=True)
        sa.Enum(name="order_request_status").drop(op.get_bind(), checkfirst=True)
