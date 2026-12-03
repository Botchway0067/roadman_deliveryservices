"""Flood the local demo database with marketplace volume data.

Creates ~8 vendors, ~48 listings, 10 customers, 8 riders and 50 orders across
every lifecycle state using the real quote/order/ledger services. Intended for
local observation only; never run against production.

Usage:
    set ROADMAN_SEED_PASSWORD=RoadMan2026!
    .venv\\Scripts\\python.exe scripts/flood_demo.py          (seed)
    .venv\\Scripts\\python.exe scripts/flood_demo.py --clean  (remove only)
"""

from __future__ import annotations

import os
import random
import sys
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import delete, select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.base import utcnow
from app.models.delivery import (
    AdminAuditLog,
    DeliveryQuote,
    DispatchOffer,
    DispatchWave,
    PartnerMode,
)
from app.models.enums import (
    DeliveryMode,
    DeliveryPriority,
    DispatchStatus,
    OrderStatus,
    PartnerModeStatus,
    PaymentMethod,
    UserRole,
    VendorCategory,
)
from app.models.ledger import LedgerEntry
from app.models.order import Order, OrderItem, OrderStatusHistory
from app.models.product import Product
from app.models.rider import RiderProfile
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.delivery import DeliveryQuoteCreate
from app.schemas.order import OrderCreate, OrderItemIn
from app.services import delivery_pricing_service, ledger_service, order_service
from app.services.delivery_pricing_service import QuoteError

EMAIL_DOMAIN = "demo.roadman.gh"
RNG = random.Random(20261203)
NOW = utcnow()

CATEGORY_IMAGES = {
    VendorCategory.FOOD: "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=600&h=400&fit=crop",
    VendorCategory.PHARMACY: "https://images.unsplash.com/photo-1587854692152-cbe660dbde88?w=600&h=400&fit=crop",
    VendorCategory.LOCAL_STORE: "https://images.unsplash.com/photo-1542838132-92c53300491e?w=600&h=400&fit=crop",
    VendorCategory.AUTO_CARE: "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?w=600&h=400&fit=crop",
}

# name, product category label, price pesewas, weight kg, package size, fragile
VENDORS = [
    {
        "slug": "flood-osu-night-kitchen",
        "name": "Osu Night Kitchen",
        "category": VendorCategory.FOOD,
        "area": "Osu",
        "lat": 5.5580,
        "lng": -0.1730,
        "address": "Oxford Street, Osu, Accra",
        "description": "Late-night jollof, waakye and grills cooked to order.",
        "products": [
            ("Jollof Rice & Chicken", "Rice dishes", 3500, 0.7, "medium", False),
            ("Waakye Special", "Rice dishes", 3000, 0.8, "medium", False),
            ("Grilled Tilapia", "Grills", 5500, 1.1, "medium", False),
            ("Fried Rice & Chicken", "Rice dishes", 3800, 0.7, "medium", False),
            ("Kelewele", "Sides", 1200, 0.3, "small", False),
            ("Meat Pie", "Pastries", 800, 0.15, "small", False),
        ],
    },
    {
        "slug": "flood-east-legon-grill",
        "name": "East Legon Grill House",
        "category": VendorCategory.FOOD,
        "area": "East Legon",
        "lat": 5.6350,
        "lng": -0.1500,
        "address": "Boundary Road, East Legon, Accra",
        "description": "Suya, kebabs and charcoal-grilled favourites.",
        "products": [
            ("Chicken Kebab", "Grills", 2500, 0.35, "medium", False),
            ("Beef Suya", "Grills", 4000, 0.45, "medium", False),
            ("Half Grilled Chicken", "Grills", 6000, 0.9, "medium", False),
            ("Fried Yam & Fish", "Sides", 4500, 0.8, "medium", False),
            ("Shito Sauce", "Sides", 500, 0.2, "small", True),
            ("Bottled Water", "Drinks", 300, 0.6, "small", False),
        ],
    },
    {
        "slug": "flood-labone-pharmacy",
        "name": "Labone Care Pharmacy",
        "category": VendorCategory.PHARMACY,
        "area": "Labone",
        "lat": 5.5620,
        "lng": -0.1770,
        "address": "La Bawaleshie Road, Labone, Accra",
        "description": "Everyday medicines and health essentials.",
        "products": [
            ("Paracetamol 500mg", "Pain relief", 800, 0.05, "small", False),
            ("ORS Sachets (10)", "Hydration", 1200, 0.1, "small", False),
            ("Vitamin C 1000mg", "Vitamins", 2200, 0.1, "small", False),
            ("Malaria Test Kit", "Testing", 3500, 0.05, "small", True),
            ("Hand Sanitiser 500ml", "Hygiene", 1500, 0.3, "small", False),
            ("Digital Thermometer", "Devices", 4500, 0.15, "small", True),
        ],
    },
    {
        "slug": "flood-adabraka-health-mart",
        "name": "Adabraka Health Mart",
        "category": VendorCategory.PHARMACY,
        "area": "Adabraka",
        "lat": 5.5590,
        "lng": -0.2080,
        "address": "Ring Road Central, Adabraka, Accra",
        "description": "Family pharmacy open late for the neighbourhood.",
        "products": [
            ("Ibuprofen 400mg", "Pain relief", 900, 0.05, "small", False),
            ("Cough Syrup 100ml", "Cold & flu", 1800, 0.2, "small", True),
            ("Multivitamin (30)", "Vitamins", 3200, 0.15, "small", False),
            ("First Aid Kit", "Health kit", 6800, 0.6, "medium", False),
            ("Face Masks (50)", "Hygiene", 2500, 0.25, "small", False),
            ("Insect Repellent", "Hygiene", 1900, 0.2, "small", False),
        ],
    },
    {
        "slug": "flood-madina-market",
        "name": "Madina Fresh Market",
        "category": VendorCategory.LOCAL_STORE,
        "area": "Madina",
        "lat": 5.6830,
        "lng": -0.1660,
        "address": "Madina Market, Accra",
        "description": "Fresh produce and household staples.",
        "products": [
            ("Bag of Tomatoes", "Produce", 2500, 2.0, "medium", False),
            ("Rice 5kg", "Staples", 9000, 5.0, "large", False),
            ("Cooking Oil 2L", "Staples", 6500, 2.1, "large", False),
            ("Eggs (Crate)", "Produce", 4200, 2.4, "large", True),
            ("Washing Powder 1kg", "Household", 1800, 1.0, "medium", False),
            ("Bottled Water Pack", "Drinks", 1500, 5.5, "large", False),
        ],
    },
    {
        "slug": "flood-spintex-grocers",
        "name": "Spintex Grocers",
        "category": VendorCategory.LOCAL_STORE,
        "area": "Spintex",
        "lat": 5.6250,
        "lng": -0.1000,
        "address": "Spintex Road, Accra",
        "description": "Everyday groceries for busy homes.",
        "products": [
            ("Bread Loaf", "Bakery", 900, 0.5, "small", False),
            ("Milk 1L", "Dairy", 2200, 1.0, "medium", False),
            ("Sugar 1kg", "Staples", 1400, 1.0, "medium", False),
            ("Plantain Bunch", "Produce", 3000, 2.2, "large", False),
            ("Onions 2kg", "Produce", 2800, 2.0, "medium", False),
            ("Toilet Paper 4-pack", "Household", 1600, 0.8, "medium", False),
        ],
    },
    {
        "slug": "flood-achimota-auto-works",
        "name": "Achimota Auto Works",
        "category": VendorCategory.AUTO_CARE,
        "area": "Achimota",
        "lat": 5.6180,
        "lng": -0.2280,
        "address": "Achimota Mile 7, Accra",
        "description": "Car care essentials and workshop supplies.",
        "products": [
            ("Engine Oil 4L", "Fluids", 18000, 4.0, "large", False),
            ("Car Wash Kit", "Cleaning", 9500, 3.0, "large", False),
            ("Tyre Pressure Gauge", "Tools", 4500, 0.2, "small", False),
            ("Wiper Blades Pair", "Parts", 12000, 0.6, "medium", False),
            ("Coolant 5L", "Fluids", 8500, 5.2, "large", False),
            ("Microfibre Towels", "Cleaning", 3500, 0.4, "small", False),
        ],
    },
    {
        "slug": "flood-airport-tyre-hub",
        "name": "Airport Tyre Hub",
        "category": VendorCategory.AUTO_CARE,
        "area": "Airport Residential",
        "lat": 5.6040,
        "lng": -0.1710,
        "address": "Airport Residential Area, Accra",
        "description": "Tyres, batteries and roadside-ready gear.",
        "products": [
            ("Brake Fluid 500ml", "Fluids", 3800, 0.5, "small", False),
            ("Battery Charger", "Tools", 22000, 3.2, "medium", False),
            ("Phone Holder", "Accessories", 4500, 0.3, "small", False),
            ("Air Freshener", "Accessories", 1200, 0.2, "small", False),
            ("Jump Starter Cables", "Tools", 15000, 2.0, "medium", False),
            ("Car Vacuum", "Tools", 26000, 2.6, "large", False),
        ],
    },
]

CUSTOMERS = [
    ("Ama Mensah", "0241000001"),
    ("Kofi Boateng", "0241000002"),
    ("Akosua Owusu", "0241000003"),
    ("Yaw Darko", "0241000004"),
    ("Efua Asante", "0241000005"),
    ("Kwame Adjei", "0241000006"),
    ("Abena Sarpong", "0241000007"),
    ("Kojo Antwi", "0241000008"),
    ("Adwoa Frimpong", "0241000009"),
    ("Nana Yeboah", "0241000010"),
]

# name, active mode, available, lat, lng, plate
RIDERS = [
    ("Kwesi Appiah", DeliveryMode.WALK, True, 5.5700, -0.1760, None),
    ("Esi Tetteh", DeliveryMode.WALK, False, 5.5680, -0.1680, None),
    ("Yussif Mahama", DeliveryMode.CYCLE, True, 5.5750, -0.1820, None),
    ("Selorm Agbeko", DeliveryMode.CYCLE, False, 5.5830, -0.1700, None),
    ("Ibrahim Fuseini", DeliveryMode.MOTO, True, 5.6000, -0.1800, "GX 4412-26"),
    ("Nana Kwarteng", DeliveryMode.MOTO, False, 5.5900, -0.1750, "GT 1187-25"),
    ("Kofi Sarfo", DeliveryMode.DRIVE, True, 5.6050, -0.1650, "GE 9088-24"),
    ("Ato Quaye", DeliveryMode.DRIVE, False, 5.6150, -0.1700, "GR 5521-26"),
]

MODE_LIMITS = {
    DeliveryMode.WALK: (10.0, 8, ["small", "medium"]),
    DeliveryMode.CYCLE: (20.0, 12, ["small", "medium", "large"]),
    DeliveryMode.MOTO: (25.0, 20, ["small", "medium", "large"]),
    DeliveryMode.DRIVE: (150.0, 50, ["small", "medium", "large", "extra_large"]),
}

STREETS = {
    "Osu": ["Oxford Street", "Ako Adjei Street", "Castle Road", "Danquah Circle"],
    "East Legon": ["Boundary Road", "American House Road", "Shiashie Road", "Adjiringanor Road"],
    "Labone": ["La Bawaleshie Road", "Coffee Street", "Second Circular Road", "Frempong Crescent"],
    "Adabraka": ["Ring Road Central", "Kojo Thompson Road", "Kanda Highway", "Abrefa Link"],
    "Madina": ["Madina Zongo Road", "Redco Estate Road", "Firestone Road", "Social Welfare Road"],
    "Spintex": ["Spintex Road", "Baastona Road", "Papaye Road", "Klagon Link"],
    "Achimota": ["Mile 7 Road", "Achimota Mall Road", "West Legon Link", "Nsawam Road"],
    "Airport Residential": ["Airport By-pass", "Liberation Road", "Kotoka Link", "Opeibea Road"],
}

STATUS_PLAN = (
    [("placed", 8)]
    + [("accepted", 7)]
    + [("preparing", 6)]
    + [("ready", 8)]
    + [("active", 7)]
    + [("delivered", 12)]
    + [("cancelled", 2)]
)


def _email(local: str) -> str:
    return f"{local}@{EMAIL_DOMAIN}"


def clean(db) -> None:
    """Remove only entities created by this script."""
    user_ids = list(
        db.scalars(select(User.id).where(User.email.like(f"%@{EMAIL_DOMAIN}"))).all()
    )
    if not user_ids:
        print("No flood demo data found.")
        return
    vendor_ids = list(
        db.scalars(select(Vendor.id).where(Vendor.owner_id.in_(user_ids))).all()
    )
    order_ids = list(
        db.scalars(
            select(Order.id).where(
                (Order.customer_id.in_(user_ids)) | (Order.vendor_id.in_(vendor_ids))
            )
        ).all()
    )
    quote_ids = list(
        db.scalars(
            select(DeliveryQuote.id).where(
                (DeliveryQuote.customer_id.in_(user_ids))
                | (DeliveryQuote.vendor_id.in_(vendor_ids))
            )
        ).all()
    )
    profile_ids = list(
        db.scalars(select(RiderProfile.id).where(RiderProfile.user_id.in_(user_ids))).all()
    )

    if order_ids:
        db.execute(delete(LedgerEntry).where(LedgerEntry.order_id.in_(order_ids)))
        db.execute(delete(DispatchOffer).where(DispatchOffer.order_id.in_(order_ids)))
        db.execute(delete(DispatchWave).where(DispatchWave.order_id.in_(order_ids)))
        db.execute(delete(OrderStatusHistory).where(OrderStatusHistory.order_id.in_(order_ids)))
        db.execute(delete(OrderItem).where(OrderItem.order_id.in_(order_ids)))
        db.execute(delete(Order).where(Order.id.in_(order_ids)))
    if quote_ids:
        db.execute(delete(DeliveryQuote).where(DeliveryQuote.id.in_(quote_ids)))
    if vendor_ids:
        db.execute(delete(Product).where(Product.vendor_id.in_(vendor_ids)))
        db.execute(delete(Vendor).where(Vendor.id.in_(vendor_ids)))
    if profile_ids:
        db.execute(delete(PartnerMode).where(PartnerMode.rider_profile_id.in_(profile_ids)))
        db.execute(delete(RiderProfile).where(RiderProfile.id.in_(profile_ids)))
    db.execute(delete(AdminAuditLog).where(AdminAuditLog.actor_id.in_(user_ids)))
    db.execute(delete(User).where(User.id.in_(user_ids)))
    db.commit()
    print(
        f"Cleaned {len(user_ids)} users, {len(vendor_ids)} vendors, "
        f"{len(order_ids)} orders and {len(quote_ids)} quotes."
    )


def _new_user(db, *, email, full_name, role, password, phone=None, verified=True) -> User:
    user = User(
        email=email,
        full_name=full_name,
        hashed_password=hash_password(password),
        role=role,
        is_verified=verified,
        phone=phone,
        phone_verified_at=utcnow() if phone and verified else None,
    )
    db.add(user)
    db.flush()
    return user


def seed(db, password: str) -> None:
    # Vendors and products
    vendors: list[Vendor] = []
    for index, spec in enumerate(VENDORS):
        owner = _new_user(
            db,
            email=_email(f"vendor{index + 1:02d}"),
            full_name=f"{spec['name']} Owner",
            role=UserRole.VENDOR,
            password=password,
            phone=f"+2332010001{index:02d}",
        )
        vendor = Vendor(
            owner_id=owner.id,
            name=spec["name"],
            slug=spec["slug"],
            category=spec["category"].value,
            description=spec["description"],
            image_url=CATEGORY_IMAGES[spec["category"]],
            address=spec["address"],
            pickup_latitude=spec["lat"],
            pickup_longitude=spec["lng"],
            pickup_landmark=spec["area"],
            commission_rate=Decimal("0.1500"),
            is_active=True,
            is_verified=True,
        )
        db.add(vendor)
        db.flush()
        vendors.append(vendor)

        for product_index, (name, category, price, weight, size, fragile) in enumerate(
            spec["products"], start=1
        ):
            db.add(
                Product(
                    vendor_id=vendor.id,
                    name=name,
                    slug=f"{spec['slug']}-{product_index}",
                    description=f"{name} from {spec['name']}, {spec['area']}.",
                    image_url=CATEGORY_IMAGES[spec["category"]],
                    category=category,
                    price_pesewas=price,
                    stock_quantity=RNG.randint(40, 120),
                    weight_kg=weight,
                    package_size=size,
                    is_fragile=fragile,
                    is_available=True,
                    is_active=True,
                )
            )
    db.flush()

    # Customers
    customers: list[User] = []
    for index, (name, phone) in enumerate(CUSTOMERS, start=1):
        customers.append(
            _new_user(
                db,
                email=_email(f"customer{index:02d}"),
                full_name=name,
                role=UserRole.CUSTOMER,
                password=password,
                phone=f"+2332{phone[-8:]}",
            )
        )

    # Riders with approved mode capability
    riders: list[tuple[User, RiderProfile]] = []
    for index, (name, mode, available, lat, lng, plate) in enumerate(RIDERS, start=1):
        user = _new_user(
            db,
            email=_email(f"rider{index:02d}"),
            full_name=name,
            role=UserRole.RIDER,
            password=password,
            phone=f"+2335010001{index:02d}",
        )
        profile = RiderProfile(
            user_id=user.id,
            vehicle_type=mode.value,
            plate_number=plate,
            active_mode=mode,
            is_available=available,
            is_verified=True,
            latitude=lat,
            longitude=lng,
            location_updated_at=NOW,
            building_reference=f"FL-{index:02d}",
        )
        db.add(profile)
        db.flush()
        max_weight, max_items, sizes = MODE_LIMITS[mode]
        db.add(
            PartnerMode(
                rider_profile_id=profile.id,
                mode=mode,
                status=PartnerModeStatus.APPROVED,
                max_weight_kg=max_weight,
                max_item_count=max_items,
                allowed_package_sizes=sizes,
                reviewed_at=NOW,
            )
        )
        riders.append((user, profile))

    # Observation admin (local only)
    _new_user(
        db,
        email=_email("admin"),
        full_name="Flood Observer Admin",
        role=UserRole.ADMIN,
        password=password,
        phone="+233551000100",
    )
    db.flush()

    # Orders through the real services
    vendor_products = {
        vendor.id: list(db.scalars(select(Product).where(Product.vendor_id == vendor.id)).all())
        for vendor in vendors
    }
    groups: list[str] = []
    for group, count in STATUS_PLAN:
        groups.extend([group] * count)

    created: list[tuple[Order, str]] = []
    for index, group in enumerate(groups):
        vendor = vendors[index % len(vendors)]
        customer = customers[(index * 7) % len(customers)]
        products = vendor_products[vendor.id]
        picks = RNG.sample(products, k=min(len(products), RNG.choice((1, 2, 2, 3))))
        items = [OrderItemIn(product_id=product.id, quantity=RNG.choice((1, 1, 2))) for product in picks]

        area = vendor.pickup_landmark or "Accra"
        lat = (vendor.pickup_latitude or 5.6) + RNG.uniform(-0.008, 0.008)
        lng = (vendor.pickup_longitude or -0.17) + RNG.uniform(-0.008, 0.008)
        address = f"{RNG.randint(1, 60)} {RNG.choice(STREETS.get(area, ['Accra Road']))}, {area}"
        priority = (
            DeliveryPriority.EXPRESS
            if index % 11 == 0
            else DeliveryPriority.ECONOMY
            if index % 7 == 0
            else DeliveryPriority.STANDARD
        )
        quote_payload = DeliveryQuoteCreate(
            vendor_id=vendor.id,
            items=items,
            delivery_address=address,
            delivery_latitude=lat,
            delivery_longitude=lng,
            delivery_notes=RNG.choice(("Call on arrival", "White gate", "Use the side entrance", None)),
            destination_landmark=f"Near {area} junction",
            location_confirmed=True,
            priority=priority,
        )
        try:
            options = delivery_pricing_service.create_quote_options(
                db, customer_id=customer.id, payload=quote_payload, commit=False
            )
        except QuoteError as exc:
            print(f"  ! quote skipped ({exc})")
            continue
        if not options.options:
            print(f"  ! no delivery options for {vendor.name} at {area}")
            continue

        if group == "ready":
            preferred = [option for option in options.options if option.mode == DeliveryMode.MOTO]
            choice = preferred[0] if preferred else options.options[index % len(options.options)]
        else:
            choice = options.options[index % len(options.options)]

        order_payload = OrderCreate(
            vendor_id=vendor.id,
            quote_id=choice.quote_id,
            items=items,
            delivery_address=address,
            delivery_latitude=lat,
            delivery_longitude=lng,
            delivery_notes=quote_payload.delivery_notes,
            destination_landmark=quote_payload.destination_landmark,
            location_confirmed=True,
            payment_method=PaymentMethod.CASH,
        )
        try:
            order = order_service.create_order(
                db, customer_id=customer.id, payload=order_payload, commit=False
            )
        except ValueError as exc:
            print(f"  ! order skipped ({exc})")
            continue
        created.append((order, group))

    # Lifecycle states
    free_rider_id = next(
        profile.user_id
        for _user, profile in riders
        if profile.active_mode == DeliveryMode.MOTO and profile.is_available
    )
    busy_rider_pool = [user for user, _profile in riders if user.id != free_rider_id]
    delivered_pool = [user for user, _ in riders]
    active_index = 0
    delivered_index = 0

    for order, group in created:
        if group == "placed":
            order.created_at = NOW - timedelta(minutes=RNG.randint(5, 300))
        elif group == "accepted":
            placed_at = NOW - timedelta(hours=RNG.randint(1, 10))
            order.created_at = placed_at
            _accept(db, order, placed_at)
        elif group == "preparing":
            placed_at = NOW - timedelta(hours=RNG.randint(1, 8))
            order.created_at = placed_at
            _accept(db, order, placed_at)
            order.status = OrderStatus.PREPARING
            _history(db, order, OrderStatus.PREPARING, placed_at + timedelta(minutes=6), "Vendor preparing order")
        elif group == "ready":
            placed_at = NOW - timedelta(minutes=RNG.randint(20, 300))
            order.created_at = placed_at
            _accept(db, order, placed_at)
            order.status = OrderStatus.PREPARING
            _history(db, order, OrderStatus.PREPARING, placed_at + timedelta(minutes=5), "Vendor preparing order")
            order.status = OrderStatus.READY
            order.dispatch_status = DispatchStatus.NOT_STARTED
            _history(db, order, OrderStatus.READY, placed_at + timedelta(minutes=18), "Order ready for dispatch")
        elif group == "active":
            placed_at = NOW - timedelta(hours=RNG.randint(1, 20))
            order.created_at = placed_at
            rider = busy_rider_pool[active_index % max(1, len(busy_rider_pool))]
            active_index += 1
            _accept(db, order, placed_at)
            order.status = OrderStatus.PREPARING
            _history(db, order, OrderStatus.PREPARING, placed_at + timedelta(minutes=5), "Vendor preparing order")
            order.status = OrderStatus.READY
            _history(db, order, OrderStatus.READY, placed_at + timedelta(minutes=15), "Order ready for dispatch")
            order.rider_id = rider.id
            order.dispatch_status = DispatchStatus.ASSIGNED
            order.assigned_at = placed_at + timedelta(minutes=20)
            order.status = OrderStatus.PICKED_UP if active_index % 2 == 0 else OrderStatus.RIDER_ASSIGNED
            _history(db, order, OrderStatus.RIDER_ASSIGNED, order.assigned_at, "Rider accepted the delivery")
            if order.status == OrderStatus.PICKED_UP:
                _history(db, order, OrderStatus.PICKED_UP, placed_at + timedelta(minutes=32), "Rider picked up the order")
        elif group == "delivered":
            delivered_at = NOW - timedelta(
                days=RNG.randint(0, 13), hours=RNG.randint(0, 20), minutes=RNG.randint(0, 59)
            )
            placed_at = delivered_at - timedelta(minutes=RNG.randint(35, 80))
            order.created_at = placed_at
            rider = delivered_pool[delivered_index % len(delivered_pool)]
            delivered_index += 1
            _accept(db, order, placed_at)
            order.status = OrderStatus.PREPARING
            _history(db, order, OrderStatus.PREPARING, placed_at + timedelta(minutes=5), "Vendor preparing order")
            order.status = OrderStatus.READY
            _history(db, order, OrderStatus.READY, placed_at + timedelta(minutes=14), "Order ready for dispatch")
            order.rider_id = rider.id
            order.dispatch_status = DispatchStatus.ASSIGNED
            order.assigned_at = placed_at + timedelta(minutes=16)
            _history(db, order, OrderStatus.RIDER_ASSIGNED, order.assigned_at, "Rider accepted the delivery")
            _history(db, order, OrderStatus.PICKED_UP, placed_at + timedelta(minutes=24), "Rider picked up the order")
            order.status = OrderStatus.DELIVERED
            order.delivered_at = delivered_at
            order.delivery_pin_generated_at = placed_at + timedelta(minutes=15)
            _history(db, order, OrderStatus.DELIVERED, delivered_at, "Delivery PIN verified; cash collected")
            ledger_service.settle_order(db, order=order)
        elif group == "cancelled":
            placed_at = NOW - timedelta(days=RNG.randint(0, 5), hours=RNG.randint(0, 5))
            order.created_at = placed_at
            _release_stock(db, order)
            order.status = OrderStatus.CANCELLED
            order.dispatch_status = DispatchStatus.CANCELLED
            _history(db, order, OrderStatus.CANCELLED, placed_at + timedelta(minutes=12), "Customer cancelled order")

    # Everyone except the free rider is offline while their active job runs
    for user, profile in riders:
        profile.is_available = user.id == free_rider_id

    db.commit()

    count_orders = db.query(Order).filter(
        Order.customer_id.in_([customer.id for customer in customers])
    ).count()
    print("\nFlood seed complete")
    print(f"  vendors   {len(vendors)}")
    print(f"  listings  {sum(len(products) for products in vendor_products.values())}")
    print(f"  customers {len(customers)}")
    print(f"  riders    {len(riders)}")
    print(f"  orders    {count_orders}")
    for status, _ in STATUS_PLAN:
        if status == "active":
            assigned = sum(1 for order, group in created if group == "active" and order.status == OrderStatus.RIDER_ASSIGNED)
            picked = sum(1 for order, group in created if group == "active" and order.status == OrderStatus.PICKED_UP)
            print(f"    rider_assigned {assigned}  picked_up {picked}")
            continue
        count = sum(1 for order, group in created if group == status)
        print(f"    {status:<12} {count}")


def _accept(db, order: Order, placed_at) -> None:
    order.status = OrderStatus.ACCEPTED
    _history(db, order, OrderStatus.ACCEPTED, placed_at + timedelta(minutes=2), "Vendor accepted order")


def _history(db, order: Order, status: OrderStatus, at, note: str) -> None:
    db.add(OrderStatusHistory(order_id=order.id, status=status, note=note, created_at=at))


def _release_stock(db, order: Order) -> None:
    items = list(db.scalars(select(OrderItem).where(OrderItem.order_id == order.id)).all())
    for item in items:
        product = db.get(Product, item.product_id)
        if product and product.stock_quantity is not None:
            product.stock_quantity += item.quantity

def main() -> None:
    password = os.environ.get("ROADMAN_SEED_PASSWORD")
    if not password:
        raise SystemExit("Set ROADMAN_SEED_PASSWORD before running this script.")
    db = SessionLocal()
    try:
        clean(db)
        if "--clean" in sys.argv:
            return
        seed(db, password)
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
