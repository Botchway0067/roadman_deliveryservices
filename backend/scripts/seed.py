"""Idempotent demo data for the RoadMan marketplace."""

from __future__ import annotations

import argparse
import os
import secrets
import sys
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.base import utcnow
from app.models.delivery import PartnerMode
from app.models.enums import DeliveryMode, PartnerModeStatus, UserRole, VendorCategory
from app.models.product import Product
from app.models.rider import RiderProfile
from app.models.user import User
from app.models.vendor import Vendor


VENDORS = [
    {
        "owner_email": "kitchen@roadman.com",
        "owner_name": "RoadMan Kitchen",
        "name": "RoadMan Kitchen",
        "slug": "roadman-kitchen",
        "category": VendorCategory.FOOD.value,
        "description": "Local comfort food, bowls, pasta and drinks delivered fast.",
        "image_url": "https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=600&h=400&fit=crop",
        "address": "East Legon, Accra, Ghana",
        "products": [
            {
                "name": "Crispy Chicken Burger",
                "slug": "crispy-chicken-burger",
                "description": "Crispy fried chicken, brioche bun, house sauce, lettuce and tomato.",
                "category": "Burgers",
                "price_pesewas": 3490,
                "image_url": "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=600&h=400&fit=crop",
            },
            {
                "name": "Salmon Poke Bowl",
                "slug": "salmon-poke-bowl",
                "description": "Fresh salmon, sushi rice, avocado, edamame and sesame dressing.",
                "category": "Bowls",
                "price_pesewas": 4550,
                "image_url": "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=600&h=400&fit=crop",
            },
            {
                "name": "Iced Latte",
                "slug": "iced-latte",
                "description": "Double shot espresso, cold milk and ice.",
                "category": "Drinks",
                "price_pesewas": 1200,
                "image_url": "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?w=600&h=400&fit=crop",
            },
            {
                "name": "Truffle Pasta",
                "slug": "truffle-pasta",
                "description": "Tagliatelle, truffle cream, parmesan and fresh herbs.",
                "category": "Pasta",
                "price_pesewas": 5290,
                "image_url": "https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?w=600&h=400&fit=crop",
            },
            {
                "name": "Buddha Bowl",
                "slug": "buddha-bowl",
                "description": "Quinoa, roasted vegetables, hummus, avocado and tahini drizzle.",
                "category": "Bowls",
                "price_pesewas": 3990,
                "image_url": "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=600&h=400&fit=crop",
            },
        ],
    },
    {
        "owner_email": "pharmacy@roadman.com",
        "owner_name": "Accra Care Pharmacy",
        "name": "Accra Care Pharmacy",
        "slug": "accra-care-pharmacy",
        "category": VendorCategory.PHARMACY.value,
        "description": "Everyday health and wellness essentials. Follow product labels and pharmacist guidance.",
        "image_url": "/images/marketplace/pharmacy.webp",
        "address": "Osu, Accra, Ghana",
        "products": [
            {
                "name": "Paracetamol 500mg — 20 tablets",
                "slug": "paracetamol-500mg-20-tablets",
                "description": "Sealed over-the-counter pain relief pack. Follow the label and advice from a qualified pharmacist.",
                "category": "Pain relief",
                "price_pesewas": 1500,
                "image_url": "/images/marketplace/pharmacy.webp",
            },
            {
                "name": "Hand Sanitiser — 250ml",
                "slug": "hand-sanitiser-250ml",
                "description": "A convenient bottle for everyday hand hygiene at home or on the move.",
                "category": "Hygiene",
                "price_pesewas": 1800,
                "image_url": "/images/marketplace/pharmacy.webp",
            },
            {
                "name": "Vitamin C 1000mg — 30 tablets",
                "slug": "vitamin-c-1000mg-30-tablets",
                "description": "A sealed daily wellness supplement. Not a substitute for a balanced diet.",
                "category": "Wellness",
                "price_pesewas": 4500,
                "image_url": "/images/marketplace/pharmacy.webp",
            },
            {
                "name": "Compact First Aid Kit",
                "slug": "compact-first-aid-kit",
                "description": "Basic dressings and supplies for a home, office or travel first aid kit.",
                "category": "First aid",
                "price_pesewas": 6500,
                "image_url": "/images/marketplace/pharmacy.webp",
            },
        ],
    },
    {
        "owner_email": "store@roadman.com",
        "owner_name": "Neon Local Store",
        "name": "Neon Local Store",
        "slug": "neon-local-store",
        "category": VendorCategory.LOCAL_STORE.value,
        "description": "Everyday groceries, household goods and small essentials from your neighbourhood store.",
        "image_url": "/images/marketplace/local-store.webp",
        "address": "Madina, Accra, Ghana",
        "products": [
            {
                "name": "Laundry Detergent — 1kg",
                "slug": "laundry-detergent-1kg",
                "description": "Everyday laundry detergent for regular washes and family households.",
                "category": "Household",
                "price_pesewas": 3200,
                "image_url": "/images/marketplace/local-store.webp",
            },
            {
                "name": "Bottled Water — 1.5L",
                "slug": "bottled-water-1-5l",
                "description": "A sealed single bottle for home, work or an event.",
                "category": "Drinks",
                "price_pesewas": 800,
                "image_url": "/images/marketplace/local-store.webp",
            },
            {
                "name": "Long Grain Rice — 5kg",
                "slug": "long-grain-rice-5kg",
                "description": "A five kilogram bag of everyday long grain rice.",
                "category": "Groceries",
                "price_pesewas": 7800,
                "image_url": "/images/marketplace/local-store.webp",
            },
            {
                "name": "USB-C Charging Cable — 1m",
                "slug": "usb-c-charging-cable-1m",
                "description": "A one metre USB-C charging and data cable for compatible devices.",
                "category": "Electronics",
                "price_pesewas": 1200,
                "image_url": "/images/marketplace/local-store.webp",
            },
        ],
    },
    {
        "owner_email": "auto@roadman.com",
        "owner_name": "Axis Auto Care",
        "name": "Axis Auto Care",
        "slug": "axis-auto-care",
        "category": VendorCategory.AUTO_CARE.value,
        "description": "Priced vehicle-care services. The provider confirms timing, location and access details after you order.",
        "image_url": "/images/marketplace/auto-care.webp",
        "address": "Dzorwulu, Accra, Ghana",
        "products": [
            {
                "name": "Basic Vehicle Inspection",
                "slug": "basic-vehicle-inspection",
                "description": "A visual check of lights, tyres, fluid levels and obvious warning signs. Findings are shared after the visit.",
                "category": "Inspection",
                "price_pesewas": 12000,
                "image_url": "/images/marketplace/auto-care.webp",
            },
            {
                "name": "Battery Test & Terminal Cleaning",
                "slug": "battery-test-terminal-cleaning",
                "description": "Battery condition testing and terminal cleaning. Any replacement parts are discussed separately before work.",
                "category": "Battery",
                "price_pesewas": 8000,
                "image_url": "/images/marketplace/auto-care.webp",
            },
            {
                "name": "Tyre Pressure Check",
                "slug": "tyre-pressure-check",
                "description": "Pressure checks for four tyres, with adjustments where the existing tyre and valve allow.",
                "category": "Tyres",
                "price_pesewas": 3000,
                "image_url": "/images/marketplace/auto-care.webp",
            },
            {
                "name": "Coolant Level Check & Top-up",
                "slug": "coolant-level-check-top-up",
                "description": "Coolant level inspection and a basic top-up using compatible coolant. Leak repairs are quoted separately.",
                "category": "Cooling",
                "price_pesewas": 6000,
                "image_url": "/images/marketplace/auto-care.webp",
            },
        ],
    },
]

VENDOR_DELIVERY_DETAILS = {
    "roadman-kitchen": {
        "pickup_latitude": 5.6360,
        "pickup_longitude": -0.1637,
        "pickup_landmark": "East Legon, Accra",
    },
    "accra-care-pharmacy": {
        "pickup_latitude": 5.5570,
        "pickup_longitude": -0.1786,
        "pickup_landmark": "Osu, Accra",
    },
    "neon-local-store": {
        "pickup_latitude": 5.6770,
        "pickup_longitude": -0.1700,
        "pickup_landmark": "Madina, Accra",
    },
    "axis-auto-care": {
        "pickup_latitude": 5.6037,
        "pickup_longitude": -0.1870,
        "pickup_landmark": "Dzorwulu, Accra",
    },
}

PRODUCT_PACKAGE_DETAILS = {
    "crispy-chicken-burger": {"weight_kg": 0.6, "package_size": "medium"},
    "salmon-poke-bowl": {"weight_kg": 0.5, "package_size": "medium"},
    "iced-latte": {"weight_kg": 0.4, "package_size": "small"},
    "truffle-pasta": {"weight_kg": 0.7, "package_size": "medium"},
    "buddha-bowl": {"weight_kg": 0.5, "package_size": "medium"},
    "paracetamol-500mg-20-tablets": {"weight_kg": 0.05, "package_size": "small"},
    "hand-sanitiser-250ml": {"weight_kg": 0.3, "package_size": "small"},
    "vitamin-c-1000mg-30-tablets": {"weight_kg": 0.1, "package_size": "small"},
    "compact-first-aid-kit": {"weight_kg": 0.8, "package_size": "medium"},
    "laundry-detergent-1kg": {"weight_kg": 1.1, "package_size": "medium"},
    "bottled-water-1-5l": {"weight_kg": 1.6, "package_size": "medium"},
    "long-grain-rice-5kg": {"weight_kg": 5.0, "package_size": "large", "is_fragile": False},
    "usb-c-charging-cable-1m": {"weight_kg": 0.05, "package_size": "small"},
    "basic-vehicle-inspection": {"weight_kg": 0.5, "package_size": "small"},
    "battery-test-terminal-cleaning": {"weight_kg": 1.0, "package_size": "small"},
    "tyre-pressure-check": {"weight_kg": 1.0, "package_size": "small"},
    "coolant-level-check-top-up": {"weight_kg": 2.0, "package_size": "medium"},
}


DEMO_CUSTOMER = {"email": "customer@roadman.com", "full_name": "Ama Mensah"}

DEMO_RIDER = {
    "email": "rider@roadman.com",
    "full_name": "Kwesi Owusu",
    "vehicle_type": "On foot",
    "building_reference": "R-12",
    "compound_name": "Palm Court",
    "active_mode": DeliveryMode.WALK,
    "latitude": 5.6365,
    "longitude": -0.1628,
}

DEMO_PHONES = {
    DEMO_CUSTOMER["email"]: "+233200000001",
    DEMO_RIDER["email"]: "+233200000002",
}

DEMO_RIDER_MODES = [
    {
        "mode": DeliveryMode.WALK,
        "max_weight_kg": 10.0,
        "max_item_count": 8,
        "allowed_package_sizes": ["small", "medium"],
    },
    {
        "mode": DeliveryMode.CYCLE,
        "max_weight_kg": 20.0,
        "max_item_count": 12,
        "allowed_package_sizes": ["small", "medium", "large"],
    },
    {
        "mode": DeliveryMode.MOTO,
        "max_weight_kg": 25.0,
        "max_item_count": 20,
        "allowed_package_sizes": ["small", "medium", "large"],
    },
]


def _ensure_demo_user(db, *, email: str, full_name: str, role: UserRole, password: str) -> User:
    phone = DEMO_PHONES.get(email)
    user = db.scalar(select(User).where(User.email == email))
    if user:
        user.full_name = full_name
        user.role = role
        user.is_active = True
        user.is_verified = True
        if phone:
            user.phone = phone
            user.phone_verified_at = utcnow()
        print(f"  · Demo user already exists: {email} ({role.value})")
        return user
    user = User(
        email=email,
        full_name=full_name,
        hashed_password=hash_password(password),
        role=role,
        is_verified=True,
        phone=phone,
        phone_verified_at=utcnow() if phone else None,
    )
    db.add(user)
    db.flush()
    print(f"  + Created demo user: {email} ({role.value})")
    return user


def seed_demo_accounts(db, password: str) -> None:
    _ensure_demo_user(
        db,
        email=DEMO_CUSTOMER["email"],
        full_name=DEMO_CUSTOMER["full_name"],
        role=UserRole.CUSTOMER,
        password=password,
    )
    rider = _ensure_demo_user(
        db,
        email=DEMO_RIDER["email"],
        full_name=DEMO_RIDER["full_name"],
        role=UserRole.RIDER,
        password=password,
    )

    profile = db.scalar(select(RiderProfile).where(RiderProfile.user_id == rider.id))
    if not profile:
        profile = RiderProfile(user_id=rider.id, is_verified=True)
        db.add(profile)
        db.flush()
        print("  + Created demo rider profile")

    profile.vehicle_type = DEMO_RIDER["vehicle_type"]
    profile.building_reference = DEMO_RIDER["building_reference"]
    profile.compound_name = DEMO_RIDER["compound_name"]
    profile.active_mode = DEMO_RIDER["active_mode"]
    profile.is_verified = True
    profile.latitude = DEMO_RIDER["latitude"]
    profile.longitude = DEMO_RIDER["longitude"]
    profile.location_updated_at = utcnow()
    profile.is_available = True

    for mode_data in DEMO_RIDER_MODES:
        capability = db.scalar(
            select(PartnerMode).where(
                PartnerMode.rider_profile_id == profile.id,
                PartnerMode.mode == mode_data["mode"],
            )
        )
        if not capability:
            capability = PartnerMode(rider_profile_id=profile.id, mode=mode_data["mode"])
            db.add(capability)
        capability.status = PartnerModeStatus.APPROVED
        capability.max_weight_kg = mode_data["max_weight_kg"]
        capability.max_item_count = mode_data["max_item_count"]
        capability.allowed_package_sizes = mode_data["allowed_package_sizes"]
        capability.reviewed_at = utcnow()
        print(f"  + Approved rider mode: {mode_data['mode'].value}")

    db.flush()
    print("  + Demo rider is online with a fresh GPS location")


def seed(catalog_only: bool = False) -> None:
    seed_password = os.environ.get("ROADMAN_SEED_PASSWORD")
    if not catalog_only and not seed_password:
        raise RuntimeError("Set ROADMAN_SEED_PASSWORD to a private value before seeding demo vendors.")

    # Catalog-only runs must not leave known-password accounts behind, so vendor
    # owners created without a seed password get an unguessable one instead.
    owner_password = seed_password or secrets.token_urlsafe(32)
    if catalog_only and not seed_password:
        print("  · No ROADMAN_SEED_PASSWORD set: vendor owners will be created with an unset random password.\n")

    db = SessionLocal()
    created_products = 0
    try:
        for vendor_data in VENDORS:
            owner = db.scalar(select(User).where(User.email == vendor_data["owner_email"]))
            if not owner:
                owner = User(
                    email=vendor_data["owner_email"],
                    full_name=vendor_data["owner_name"],
                    hashed_password=hash_password(owner_password),
                    role=UserRole.VENDOR,
                    is_verified=True,
                )
                db.add(owner)
                db.flush()
                print(f"  + Created vendor owner: {owner.email}")
            else:
                print(f"  · Vendor owner already exists: {owner.email}")

            vendor = db.scalar(select(Vendor).where(Vendor.slug == vendor_data["slug"]))
            if not vendor:
                vendor = Vendor(
                    owner_id=owner.id,
                    name=vendor_data["name"],
                    slug=vendor_data["slug"],
                    category=vendor_data["category"],
                    description=vendor_data["description"],
                    image_url=vendor_data["image_url"],
                    address=vendor_data["address"],
                    commission_rate=Decimal("0.1500"),
                    is_active=True,
                    is_verified=True,
                    **VENDOR_DELIVERY_DETAILS[vendor_data["slug"]],
                )
                db.add(vendor)
                db.flush()
                print(f"  + Created vendor: {vendor.name} ({vendor.category})")
            else:
                vendor.category = vendor_data["category"]
                for field, value in VENDOR_DELIVERY_DETAILS[vendor_data["slug"]].items():
                    if getattr(vendor, field) is None:
                        setattr(vendor, field, value)
                print(f"  · Vendor already exists: {vendor.name} ({vendor.category})")

            for product_data in vendor_data["products"]:
                existing = db.scalar(
                    select(Product).where(
                        Product.slug == product_data["slug"],
                        Product.vendor_id == vendor.id,
                    )
                )
                if existing:
                    for field, value in PRODUCT_PACKAGE_DETAILS.get(product_data["slug"], {}).items():
                        if getattr(existing, field) is None:
                            setattr(existing, field, value)
                    print(f"  · Listing already exists: {product_data['name']}")
                    continue
                db.add(
                    Product(
                        vendor_id=vendor.id,
                        is_available=True,
                        is_active=True,
                        **PRODUCT_PACKAGE_DETAILS.get(product_data["slug"], {}),
                        **product_data,
                    )
                )
                created_products += 1
                print(f"  + Created listing: {product_data['name']}")

        db.commit()
        if not catalog_only:
            seed_demo_accounts(db, seed_password)
            db.commit()
        print(f"\nSeed complete. {created_products} new listings created across {len(VENDORS)} categories.")
    except Exception as exc:
        db.rollback()
        print(f"\nSeed failed: {exc}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed RoadMan vendors and products.")
    parser.add_argument(
        "--catalog-only",
        action="store_true",
        help="Create vendors and listings only. Skips demo rider/customer accounts and does not require ROADMAN_SEED_PASSWORD.",
    )
    args = parser.parse_args()
    print("Seeding marketplace database...\n")
    seed(catalog_only=args.catalog_only)
