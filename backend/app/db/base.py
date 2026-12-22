from app.models.base import Base  # noqa: F401
# Import all models so Alembic autogenerate sees them
from app.models import (  # noqa: F401
    user,
    vendor,
    product,
    order,
    order_request,
    ledger,
    payment,
    rider,
    delivery,
    verification,
    device_token,
)