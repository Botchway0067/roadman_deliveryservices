"""
Import this in any standalone script that touches the DB.
It loads every model into SQLAlchemy's mapper registry so relationships
('Product.vendor', 'Order.items', etc.) resolve correctly.
"""
from app.db.session import SessionLocal  # noqa: F401
from app.db.base import Base  # noqa: F401 — this imports ALL models

def get_db():
    return SessionLocal()