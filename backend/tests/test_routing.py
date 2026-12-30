import unittest
import uuid
from datetime import timedelta
from decimal import Decimal

from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.core.security import create_access_token
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models.base import utcnow
from app.models.delivery import PartnerMode
from app.models.enums import (
    DeliveryMode,
    DeliveryPriority,
    OrderRequestStatus,
    OrderStatus,
    PartnerModeStatus,
    RequestOfferStatus,
    UserRole,
    VendorCategory,
)
from app.models.order import Order
from app.models.order_request import OrderRequest, VendorRequestOffer
from app.models.product import Product
from app.models.rider import RiderProfile
from app.models.user import User
from app.models.vendor import Vendor
from app.schemas.delivery import DeliveryQuoteCreate
from app.schemas.order import OrderCreate, OrderItemIn
from app.schemas.order_request import (
    OrderRequestConfirm,
    OrderRequestCreate,
    VendorRequestAccept,
    VendorRequestDecline,
)
from app.services import (
    delivery_pricing_service,
    dispatch_service,
    order_request_service,
    order_service,
    rider_service,
)


class RoutingFixture(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine, expire_on_commit=False)
        self.customer = self._user("customer@example.com", UserRole.CUSTOMER)
        self.vendor_a, self.owner_a = self._vendor("Alpha Shop", VendorCategory.FOOD)
        self.vendor_b, self.owner_b = self._vendor("Beta Kitchen", VendorCategory.FOOD)
        self.vendor_c, self.owner_c = self._vendor("Care Pharmacy", VendorCategory.PHARMACY)
        self.product_a = self._product(self.vendor_a, "Jollof Rice", 2500, 5)
        self.product_b = self._product(self.vendor_b, "Jollof Rice Special", 2800, 8)
        self.product_c = self._product(self.vendor_c, "Paracetamol", 500, 20)
        self.partner, self.partner_profile, self.partner_mode = self._approved_partner()
        self.db.commit()

    def tearDown(self) -> None:
        self.db.close()
        self.engine.dispose()

    def _user(self, email: str, role: UserRole, *, verified: bool = False) -> User:
        user = User(
            email=email,
            full_name=email.split("@")[0].title(),
            hashed_password="unused",
            role=role,
            is_verified=verified,
            phone=f"+23320{uuid.uuid4().int % 10_000_000:07d}" if role == UserRole.CUSTOMER else None,
            phone_verified_at=utcnow() if role == UserRole.CUSTOMER else None,
        )
        self.db.add(user)
        self.db.flush()
        return user

    def _vendor(self, name: str, category: VendorCategory) -> tuple[Vendor, User]:
        owner = self._user(f"{name.lower().replace(' ', '-')}@example.com", UserRole.VENDOR)
        vendor = Vendor(
            owner_id=owner.id,
            name=name,
            category=category.value,
            slug=name.lower().replace(" ", "-"),
            address=f"{name}, Accra",
            pickup_latitude=5.6037,
            pickup_longitude=-0.1870,
            building_reference=f"{name.lower()}-building",
            commission_rate=Decimal("0.15"),
            is_active=True,
            is_verified=True,
        )
        self.db.add(vendor)
        self.db.flush()
        return vendor, owner

    def _product(
        self, vendor: Vendor, name: str, price: int, stock: int | None
    ) -> Product:
        product = Product(
            vendor_id=vendor.id,
            name=name,
            slug=f"{name.lower().replace(' ', '-')}-{uuid.uuid4().hex[:8]}",
            price_pesewas=price,
            stock_quantity=stock,
            weight_kg=0.5,
            package_size="small",
        )
        self.db.add(product)
        self.db.flush()
        return product

    def _approved_partner(self) -> tuple[User, RiderProfile, PartnerMode]:
        user = self._user("partner@example.com", UserRole.RIDER, verified=True)
        profile = RiderProfile(
            user_id=user.id,
            vehicle_type="Motorcycle",
            plate_number="GT-1234-26",
            active_mode=DeliveryMode.MOTO,
            building_reference="alpha-shop-building",
            is_available=True,
            is_verified=True,
            latitude=5.6037,
            longitude=-0.1870,
            location_updated_at=utcnow(),
        )
        self.db.add(profile)
        self.db.flush()
        capability = PartnerMode(
            rider_profile_id=profile.id,
            mode=DeliveryMode.MOTO,
            status=PartnerModeStatus.APPROVED,
            max_weight_kg=25,
            max_item_count=20,
            allowed_package_sizes=["small", "medium", "large"],
        )
        self.db.add(capability)
        self.db.flush()
        return user, profile, capability

    def _quote(
        self,
        *,
        vendor: Vendor | None = None,
        product: Product | None = None,
        quantity: int = 1,
        address: str = "12 Independence Avenue, Accra",
        latitude: float = 5.6137,
        longitude: float = -0.1870,
        priority: DeliveryPriority = DeliveryPriority.STANDARD,
    ):
        vendor = vendor or self.vendor_a
        product = product or self.product_a
        options = delivery_pricing_service.create_quote_options(
            self.db,
            customer_id=self.customer.id,
            payload=DeliveryQuoteCreate(
                vendor_id=vendor.id,
                items=[OrderItemIn(product_id=product.id, quantity=quantity)],
                delivery_address=address,
                delivery_latitude=latitude,
                delivery_longitude=longitude,
                priority=priority,
            ),
        )
        option = next((item for item in options.options if item.mode == DeliveryMode.MOTO), None)
        self.assertIsNotNone(option, "Moto should be available in the fixture")
        return option

    def _order_payload(self, quote, *, address: str = "12 Independence Avenue, Accra") -> OrderCreate:
        return OrderCreate(
            vendor_id=quote.vendor_id,
            quote_id=quote.quote_id,
            items=[OrderItemIn(product_id=self.product_a.id, quantity=1)],
            delivery_address=address,
            delivery_latitude=5.6137,
            delivery_longitude=-0.1870,
        )

    def _request(self) -> OrderRequest:
        quote = self._quote(quantity=2)
        return order_request_service.create_request(
            self.db,
            customer_id=self.customer.id,
            payload=OrderRequestCreate(
                product_id=self.product_a.id,
                quantity=2,
                quote_id=quote.quote_id,
                delivery_address="12 Independence Avenue, Accra",
                delivery_latitude=5.6137,
                delivery_longitude=-0.1870,
            ),
        )


class RoutingTests(RoutingFixture):
    def test_broadcast_only_targets_active_matching_category_vendors(self) -> None:
        request = self._request()
        offers = self.db.scalars(
            select(VendorRequestOffer).where(VendorRequestOffer.request_id == request.id)
        ).all()
        self.assertEqual({offer.vendor_id for offer in offers}, {self.vendor_a.id, self.vendor_b.id})
        self.assertEqual(request.vendor_category, VendorCategory.FOOD.value)
        self.assertEqual(request.delivery_latitude, 5.6137)

    def test_accept_requires_customer_confirmation_before_stock_reservation(self) -> None:
        request = self._request()
        offer_b = self.db.scalar(
            select(VendorRequestOffer).where(
                VendorRequestOffer.request_id == request.id,
                VendorRequestOffer.vendor_id == self.vendor_b.id,
            )
        )
        order_request_service.decline_vendor_offer(
            self.db,
            vendor_id=self.vendor_b.id,
            offer_id=offer_b.id,
            payload=VendorRequestDecline(note="No stock"),
        )
        offer_a = self.db.scalar(
            select(VendorRequestOffer).where(
                VendorRequestOffer.request_id == request.id,
                VendorRequestOffer.vendor_id == self.vendor_a.id,
            )
        )
        accepted = order_request_service.accept_vendor_offer(
            self.db,
            vendor_id=self.vendor_a.id,
            offer_id=offer_a.id,
            payload=VendorRequestAccept(product_id=self.product_a.id),
        )
        self.db.refresh(request)
        self.db.refresh(self.product_a)
        self.assertEqual(accepted.status, RequestOfferStatus.ACCEPTED)
        self.assertEqual(request.status, OrderRequestStatus.AWAITING_CONFIRMATION)
        self.assertIsNone(request.order_id)
        self.assertEqual(self.product_a.stock_quantity, 5)
        self.assertIsNotNone(accepted.quote_id)

        confirmed = order_request_service.confirm_customer_request(
            self.db,
            request_id=request.id,
            customer_id=self.customer.id,
            payload=OrderRequestConfirm(offer_id=offer_a.id),
        )
        self.db.refresh(self.product_a)
        self.assertEqual(confirmed.status, OrderRequestStatus.ACCEPTED)
        self.assertIsNotNone(confirmed.order_id)
        self.assertEqual(self.product_a.stock_quantity, 3)
        order = self.db.get(Order, confirmed.order_id)
        self.assertEqual(order.vendor_id, self.vendor_a.id)
        self.assertEqual(order.items[0].quantity, 2)
        self.assertEqual(order.delivery_latitude, 5.6137)
        self.assertEqual(order.delivery_mode, DeliveryMode.MOTO)

        with self.assertRaises(order_request_service.RequestStateError):
            order_request_service.accept_vendor_offer(
                self.db,
                vendor_id=self.vendor_a.id,
                offer_id=offer_a.id,
                payload=VendorRequestAccept(product_id=self.product_a.id),
            )

    def test_accept_preserves_winner_with_production_autoflush_disabled(self) -> None:
        request = self._request()
        offer = self.db.scalar(
            select(VendorRequestOffer).where(
                VendorRequestOffer.request_id == request.id,
                VendorRequestOffer.vendor_id == self.vendor_a.id,
            )
        )
        self.db.autoflush = False
        accepted = order_request_service.accept_vendor_offer(
            self.db,
            vendor_id=self.vendor_a.id,
            offer_id=offer.id,
            payload=VendorRequestAccept(product_id=self.product_a.id),
        )

        with Session(self.engine, expire_on_commit=False) as verification_db:
            persisted_offer = verification_db.get(VendorRequestOffer, offer.id)
            persisted_request = verification_db.get(OrderRequest, request.id)
            self.assertEqual(persisted_offer.status, RequestOfferStatus.ACCEPTED)
            self.assertEqual(persisted_request.status, OrderRequestStatus.AWAITING_CONFIRMATION)
            self.assertIsNone(persisted_request.order_id)
            statuses = verification_db.scalars(
                select(VendorRequestOffer.status).where(
                    VendorRequestOffer.request_id == request.id
                )
            ).all()
            self.assertEqual(statuses.count(RequestOfferStatus.ACCEPTED), 1)
            self.assertEqual(statuses.count(RequestOfferStatus.CLOSED), 1)
        self.assertEqual(accepted.status, RequestOfferStatus.ACCEPTED)

    def test_vendor_cannot_accept_with_another_vendors_product(self) -> None:
        request = self._request()
        offer = self.db.scalar(
            select(VendorRequestOffer).where(
                VendorRequestOffer.request_id == request.id,
                VendorRequestOffer.vendor_id == self.vendor_a.id,
            )
        )
        with self.assertRaises(ValueError):
            order_request_service.accept_vendor_offer(
                self.db,
                vendor_id=self.vendor_a.id,
                offer_id=offer.id,
                payload=VendorRequestAccept(product_id=self.product_b.id),
            )
        self.db.refresh(request)
        self.db.refresh(self.product_a)
        self.assertEqual(request.status, OrderRequestStatus.OPEN)
        self.assertEqual(self.product_a.stock_quantity, 5)

    def test_direct_order_reserves_and_cancellation_releases_stock(self) -> None:
        quote = self._quote(quantity=3, address="5 Greenwood Street, Accra")
        order = order_service.create_order(
            self.db,
            customer_id=self.customer.id,
            payload=OrderCreate(
                vendor_id=self.vendor_a.id,
                quote_id=quote.quote_id,
                items=[OrderItemIn(product_id=self.product_a.id, quantity=3)],
                delivery_address="5 Greenwood Street, Accra",
                delivery_latitude=5.6137,
                delivery_longitude=-0.1870,
            ),
        )
        self.db.refresh(self.product_a)
        self.assertEqual(self.product_a.stock_quantity, 2)
        self.assertEqual(order.delivery_fee_pesewas, quote.delivery_fee_pesewas)
        order_service.release_order_stock(self.db, order=order)
        self.db.commit()
        self.db.refresh(self.product_a)
        self.assertEqual(self.product_a.stock_quantity, 5)

    def test_expired_request_cannot_be_accepted(self) -> None:
        request = self._request()
        request.expires_at = utcnow() - timedelta(minutes=1)
        self.db.commit()
        offer = self.db.scalar(
            select(VendorRequestOffer).where(
                VendorRequestOffer.request_id == request.id,
                VendorRequestOffer.vendor_id == self.vendor_a.id,
            )
        )
        with self.assertRaises(order_request_service.RequestStateError):
            order_request_service.accept_vendor_offer(
                self.db,
                vendor_id=self.vendor_a.id,
                offer_id=offer.id,
                payload=VendorRequestAccept(product_id=self.product_a.id),
            )
        self.db.refresh(request)
        self.assertEqual(request.status, OrderRequestStatus.EXPIRED)

    def test_location_validation_and_distance_helpers(self) -> None:
        with self.assertRaises(ValidationError):
            OrderCreate(
                vendor_id=self.vendor_a.id,
                quote_id=uuid.uuid4(),
                items=[OrderItemIn(product_id=self.product_a.id)],
                delivery_address="12 Independence Avenue, Accra",
                delivery_latitude=5.6,
            )
        distance = rider_service.haversine_km(
            from_latitude=5.6037,
            from_longitude=-0.1870,
            to_latitude=5.6137,
            to_longitude=-0.1870,
        )
        self.assertAlmostEqual(distance, 1.11, places=1)
        bounds = rider_service.coordinate_bounds(
            latitude=5.6037, longitude=-0.1870, radius_km=10
        )
        self.assertLess(bounds[0], 5.6037)
        self.assertGreater(bounds[1], 5.6037)

    def test_stale_rider_location_is_not_fresh(self) -> None:
        profile = RiderProfile(
            user_id=self.owner_a.id,
            latitude=5.6037,
            longitude=-0.1870,
            location_updated_at=utcnow() - timedelta(minutes=30),
            is_available=True,
        )
        self.db.add(profile)
        self.db.commit()
        self.assertFalse(rider_service.location_is_fresh(profile))


class ApiRoutingTests(RoutingFixture):
    def setUp(self) -> None:
        super().setUp()
        app.dependency_overrides[get_db] = self._override_db
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.client.close()
        app.dependency_overrides.pop(get_db, None)
        super().tearDown()

    def _override_db(self):
        db = Session(self.engine, expire_on_commit=False, autoflush=False)
        try:
            yield db
        finally:
            db.close()

    def _headers(self, user: User) -> dict[str, str]:
        token = create_access_token(str(user.id), user.role.value)
        return {"Authorization": f"Bearer {token}"}

    def _create_request(self) -> dict:
        quote = self._quote(quantity=2)
        response = self.client.post(
            "/api/v1/order-requests",
            headers=self._headers(self.customer),
            json={
                "product_id": str(self.product_a.id),
                "quantity": 2,
                "quote_id": str(quote.quote_id),
                "delivery_address": "12 Independence Avenue, Accra",
                "delivery_latitude": 5.6137,
                "delivery_longitude": -0.1870,
            },
        )
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def test_request_api_serializes_offers_and_enforces_roles(self) -> None:
        quote = self._quote(quantity=2)
        payload = {
            "product_id": str(self.product_a.id),
            "quantity": 2,
            "quote_id": str(quote.quote_id),
            "delivery_address": "12 Independence Avenue, Accra",
            "delivery_latitude": 5.6137,
            "delivery_longitude": -0.1870,
        }
        self.assertEqual(self.client.post("/api/v1/order-requests", json=payload).status_code, 401)
        self.assertEqual(
            self.client.post(
                "/api/v1/order-requests", headers=self._headers(self.owner_a), json=payload
            ).status_code,
            403,
        )

        created = self._create_request()
        self.assertEqual(created["vendor_category"], "food")
        self.assertEqual(created["offer_count"], 2)

        offers_response = self.client.get(
            "/api/v1/vendor/requests", headers=self._headers(self.owner_a)
        )
        self.assertEqual(offers_response.status_code, 200, offers_response.text)
        offers = offers_response.json()
        self.assertEqual(len(offers), 1)
        self.assertEqual(offers[0]["vendor_name"], "Alpha Shop")
        self.assertEqual(offers[0]["request"]["id"], created["id"])
        self.assertEqual(
            self.client.get(
                "/api/v1/vendor/requests", headers=self._headers(self.owner_c)
            ).json(),
            [],
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/vendor/requests", headers=self._headers(self.customer)
            ).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(
                "/api/v1/order-requests", headers=self._headers(self.owner_a)
            ).status_code,
            403,
        )

        accepted_response = self.client.post(
            f"/api/v1/vendor/requests/{offers[0]['id']}/accept",
            headers=self._headers(self.owner_a),
            json={"product_id": str(self.product_a.id)},
        )
        self.assertEqual(accepted_response.status_code, 200, accepted_response.text)
        accepted = accepted_response.json()
        self.assertEqual(accepted["status"], "accepted")
        self.assertEqual(accepted["request"]["status"], "awaiting_confirmation")
        self.assertIsNone(accepted["request"]["order_id"])
        self.assertIsNotNone(accepted["request"]["final_quote"])

        confirmed_response = self.client.post(
            f"/api/v1/order-requests/{created['id']}/confirm",
            headers=self._headers(self.customer),
            json={"offer_id": offers[0]["id"]},
        )
        self.assertEqual(confirmed_response.status_code, 200, confirmed_response.text)
        self.assertEqual(confirmed_response.json()["status"], "accepted")
        self.assertIsNotNone(confirmed_response.json()["order_id"])

        detail = self.client.get(
            f"/api/v1/order-requests/{created['id']}", headers=self._headers(self.customer)
        )
        self.assertEqual(detail.status_code, 200, detail.text)
        self.assertEqual(detail.json()["status"], "accepted")
        self.assertEqual(
            self.client.get(
                "/api/v1/vendor/requests", headers=self._headers(self.owner_b)
            ).json(),
            [],
        )

    def test_auth_me_returns_only_the_authenticated_profile(self) -> None:
        unauthenticated = self.client.get("/api/v1/auth/me")
        self.assertEqual(unauthenticated.status_code, 401)

        response = self.client.get("/api/v1/auth/me", headers=self._headers(self.customer))
        self.assertEqual(response.status_code, 200, response.text)
        profile = response.json()
        self.assertEqual(profile["id"], str(self.customer.id))
        self.assertEqual(profile["email"], self.customer.email)
        self.assertEqual(profile["full_name"], self.customer.full_name)
        self.assertEqual(profile["role"], "customer")
        self.assertNotIn("hashed_password", profile)

    def test_request_cancellation_is_scoped_to_its_customer(self) -> None:
        created = self._create_request()
        other_customer = self._user("other-customer@example.com", UserRole.CUSTOMER)
        self.db.commit()

        missing = self.client.get(
            f"/api/v1/order-requests/{created['id']}",
            headers=self._headers(other_customer),
        )
        self.assertEqual(missing.status_code, 404)

        cancelled = self.client.post(
            f"/api/v1/order-requests/{created['id']}/cancel",
            headers=self._headers(self.customer),
        )
        self.assertEqual(cancelled.status_code, 200, cancelled.text)
        self.assertEqual(cancelled.json()["status"], "cancelled")
        self.assertEqual(
            self.client.get(
                "/api/v1/vendor/requests", headers=self._headers(self.owner_a)
            ).json(),
            [],
        )

    def test_rider_targeted_offers_and_single_active_job(self) -> None:
        location = self.client.patch(
            "/api/v1/rider/profile/location",
            headers=self._headers(self.partner),
            json={"latitude": 5.6037, "longitude": -0.1870},
        )
        self.assertEqual(location.status_code, 200, location.text)
        available = self.client.patch(
            "/api/v1/rider/profile/availability",
            headers=self._headers(self.partner),
            json={"is_available": True},
        )
        self.assertEqual(available.status_code, 200, available.text)

        quote = self._quote()
        second_quote = self._quote()
        order = order_service.create_order(
            self.db,
            customer_id=self.customer.id,
            payload=self._order_payload(quote),
        )
        order.status = OrderStatus.READY
        self.db.commit()
        dispatch_service.start_dispatch(self.db, order_id=order.id)
        self.db.refresh(order)

        self.assertEqual(
            self.client.get("/api/v1/rider/jobs", headers=self._headers(self.partner)).json(),
            [],
        )
        offers_response = self.client.get(
            "/api/v1/rider/offers", headers=self._headers(self.partner)
        )
        self.assertEqual(offers_response.status_code, 200, offers_response.text)
        offers = offers_response.json()
        self.assertEqual(len(offers), 1)
        self.assertEqual(offers[0]["order_id"], str(order.id))
        self.assertNotIn("delivery_address", offers[0])
        self.assertNotIn("customer_phone", offers[0])

        accepted = self.client.post(
            f"/api/v1/rider/offers/{offers[0]['id']}/accept",
            headers=self._headers(self.partner),
        )
        self.assertEqual(accepted.status_code, 200, accepted.text)
        self.assertEqual(accepted.json()["status"], "rider_assigned")
        self.assertEqual(accepted.json()["delivery_address"], "12 Independence Avenue, Accra")

        self.partner_profile.is_available = True
        second_order = order_service.create_order(
            self.db,
            customer_id=self.customer.id,
            payload=self._order_payload(second_quote),
        )
        second_order.status = OrderStatus.READY
        self.db.commit()
        dispatch_service.start_dispatch(self.db, order_id=second_order.id)
        self.assertEqual(
            self.client.get("/api/v1/rider/offers", headers=self._headers(self.partner)).json(),
            [],
        )
        remaining = self.client.get(
            "/api/v1/rider/jobs", headers=self._headers(self.partner)
        ).json()
        self.assertEqual([job["id"] for job in remaining], [str(order.id)])
        self.assertEqual(
            self.client.post(
                f"/api/v1/rider/jobs/{second_order.id}/accept",
                headers=self._headers(self.partner),
            ).status_code,
            404,
        )


    def test_removed_vendor_product_disappears_from_vendor_and_public_catalogs(self) -> None:
        listing = self.client.get(
            "/api/v1/vendor/products", headers=self._headers(self.owner_a)
        )
        self.assertEqual(listing.status_code, 200, listing.text)
        self.assertIn(str(self.product_a.id), {item["id"] for item in listing.json()})
        public_before = self.client.get("/api/v1/products")
        self.assertEqual(public_before.status_code, 200, public_before.text)
        self.assertIn(str(self.product_a.id), {item["id"] for item in public_before.json()})

        removed = self.client.delete(
            f"/api/v1/vendor/products/{self.product_a.id}",
            headers=self._headers(self.owner_a),
        )
        self.assertEqual(removed.status_code, 204, removed.text)

        listing_after = self.client.get(
            "/api/v1/vendor/products", headers=self._headers(self.owner_a)
        )
        self.assertEqual(listing_after.status_code, 200, listing_after.text)
        self.assertNotIn(str(self.product_a.id), {item["id"] for item in listing_after.json()})
        public_after = self.client.get("/api/v1/products")
        self.assertEqual(public_after.status_code, 200, public_after.text)
        self.assertNotIn(str(self.product_a.id), {item["id"] for item in public_after.json()})
        self.assertEqual(
            self.client.get(f"/api/v1/products/{self.product_a.id}").status_code,
            404,
        )

        self.db.expire_all()
        stored = self.db.get(Product, self.product_a.id)
        self.assertIsNotNone(stored)
        self.assertFalse(stored.is_active)
        self.assertFalse(stored.is_available)


if __name__ == "__main__":
    unittest.main()
