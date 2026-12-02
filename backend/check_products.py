from app.db.session import SessionLocal
from app.models.product import Product
from app.models.vendor import Vendor  # noqa: F401 — needed so SQLAlchemy can resolve Product.vendor
from sqlalchemy import select

db = SessionLocal()
products = db.scalars(select(Product).order_by(Product.name)).all()
print(f'Products: {len(products)}\n')
for p in products:
    print(f'  {p.name:30} GH₵{p.price_pesewas/100:>6.2f}  [{p.category}]')
db.close()