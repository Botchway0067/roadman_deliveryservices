import unittest
import uuid
from unittest import mock

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.base import Base
from app.models.device_token import DeviceToken
from app.models.enums import OrderStatus, UserRole
from app.models.order import Order
from app.models.user import User
from app.models.vendor import Vendor
from app.services import notifications
from test_phase1_regressions import Phase1ApiFixture

VALID_TOKEN = "ExponentPushToken[roadman-test-token-1]"
SECOND_TOKEN = "ExponentPushToken[roadman-test-token-2]"


class _Response:
    def __init__(self, status_code: int = 200, payload: dict | None = None) -> None:
        self.status_code = status_code
        self._payload = payload or {"data": []}
        self.text = str(self._payload)

    def json(self) -> dict:
        return self._payload


def _order_with_people() -> tuple[Order, User, User, User]:
    customer = User(
        id=uuid.uuid4(),
        email="push-customer@example.com",
        full_name="Ama",
        phone="0241234567",
        hashed_password="x",
    )
    owner = User(
        id=uuid.uuid4(),
        email="push-vendor@example.com",
        full_name="Kofi",
        phone="0201234567",
        hashed_password="x",
    )
    rider = User(
        id=uuid.uuid4(),
        email="push-rider@example.com",
        full_name="Yaw",
        phone="0271234567",
        hashed_password="x",
    )
    vendor = Vendor(id=uuid.uuid4(), owner_id=owner.id, name="Ama Foods", slug="ama-foods")
    vendor.owner = owner
    order = Order(
        id=uuid.uuid4(),
        customer_id=customer.id,
        vendor_id=vendor.id,
        rider_id=rider.id,
        total_pesewas=12500,
        pickup_address="Osu, Accra",
        delivery_pin="482913",
    )
    order.customer = customer
    order.vendor = vendor
    return order, customer, owner, rider


class PushNotificationContentTests(unittest.TestCase):
    def test_order_events_include_push_recipient_and_safe_copy(self) -> None:
        order, customer, owner, rider = _order_with_people()

        placed = notifications._order_notifications(order, rider, "placed")
        by_audience = {note.audience: note for note in placed}
        self.assertEqual(set(by_audience), {"customer", "vendor"})
        self.assertEqual(by_audience["customer"].user_id, customer.id)
        self.assertEqual(by_audience["vendor"].user_id, owner.id)
        self.assertTrue(by_audience["customer"].push_title)
        self.assertTrue(by_audience["customer"].push_body)

        assigned = {note.audience: note for note in notifications._order_notifications(order, rider, "rider_assigned")}
        self.assertEqual(set(assigned), {"customer", "rider"})
        self.assertEqual(assigned["rider"].user_id, rider.id)
        self.assertEqual(assigned["rider"].push_title, "New delivery job")
        self.assertIn("Osu, Accra", assigned["rider"].push_body)

        for event in ("placed", "paid", "accepted", "preparing", "ready", "cancelled", "rider_assigned", "picked_up", "delivered"):
            for note in notifications._order_notifications(order, rider, event):
                self.assertIsNotNone(note.user_id)
                self.assertNotIn("482913", note.push_body)
                self.assertNotIn("482913", note.body)
                self.assertNotIn("482913", note.sms)


class ExpoPushSenderTests(Phase1ApiFixture):
    def test_send_push_payload_and_invalid_token_detection(self) -> None:
        messages = [
            notifications.PushMessage(
                token=VALID_TOKEN, title="Order accepted", body="Ama Foods accepted order.", data={"order_id": "1"}
            ),
            notifications.PushMessage(
                token=SECOND_TOKEN, title="On the way", body="Your rider picked up.", data={"order_id": "2"}
            ),
        ]
        response = _Response(
            payload={
                "data": [
                    {"status": "ok", "id": "ticket-1"},
                    {
                        "status": "error",
                        "message": "Device is not registered",
                        "details": {"error": "DeviceNotRegistered"},
                    },
                ]
            }
        )
        with mock.patch.object(settings, "PUSH_NOTIFICATIONS_ENABLED", True):
            with mock.patch("app.services.notifications.httpx.post", return_value=response) as post:
                invalid = notifications.send_push(messages)

        self.assertEqual(invalid, [SECOND_TOKEN])
        post.assert_called_once()
        url = post.call_args.args[0]
        self.assertEqual(url, notifications.EXPO_PUSH_URL)
        sent = post.call_args.kwargs["json"]
        self.assertEqual(len(sent), 2)
        self.assertEqual(sent[0]["to"], VALID_TOKEN)
        self.assertEqual(sent[0]["title"], "Order accepted")
        self.assertEqual(sent[0]["data"], {"order_id": "1"})
        self.assertEqual(sent[0]["channelId"], "orders")
        self.assertEqual(sent[1]["to"], SECOND_TOKEN)

    def test_send_push_is_disabled_by_default_and_chunks_messages(self) -> None:
        message = notifications.PushMessage(token=VALID_TOKEN, title="T", body="B", data={})
        with mock.patch.object(settings, "PUSH_NOTIFICATIONS_ENABLED", False):
            with mock.patch("app.services.notifications.httpx.post") as post:
                self.assertEqual(notifications.send_push([message]), [])
        post.assert_not_called()

        many = [message] * (notifications.EXPO_PUSH_CHUNK_SIZE + 5)
        ok = _Response(payload={"data": [{"status": "ok"}] * notifications.EXPO_PUSH_CHUNK_SIZE})
        with mock.patch.object(settings, "PUSH_NOTIFICATIONS_ENABLED", True):
            with mock.patch("app.services.notifications.httpx.post", return_value=ok) as post:
                notifications.send_push(many)
        self.assertEqual(post.call_count, 2)

        with mock.patch.object(settings, "PUSH_NOTIFICATIONS_ENABLED", True):
            with mock.patch("app.services.notifications.httpx.post", side_effect=notifications.httpx.ConnectError("down")):
                self.assertEqual(notifications.send_push([message]), [])

    def test_access_token_header_is_sent_when_configured(self) -> None:
        message = notifications.PushMessage(token=VALID_TOKEN, title="T", body="B", data={})
        response = _Response(payload={"data": [{"status": "ok"}]})
        with mock.patch.object(settings, "PUSH_NOTIFICATIONS_ENABLED", True):
            with mock.patch.object(settings, "EXPO_PUSH_ACCESS_TOKEN", "secret-token"):
                with mock.patch("app.services.notifications.httpx.post", return_value=response) as post:
                    notifications.send_push([message])
        headers = post.call_args.kwargs["headers"]
        self.assertEqual(headers["Authorization"], "Bearer secret-token")


class PushTokenApiTests(Phase1ApiFixture):
    def test_device_token_registration_requires_auth_and_valid_token(self) -> None:
        url = "/api/v1/notifications/device-tokens"
        self.assertEqual(self.client.post(url, json={"token": VALID_TOKEN, "platform": "android"}).status_code, 401)
        bad = self.client.post(url, headers=self._headers(self.customer), json={"token": "not-a-token", "platform": "android"})
        self.assertEqual(bad.status_code, 422, bad.text)
        bad_platform = self.client.post(url, headers=self._headers(self.customer), json={"token": VALID_TOKEN, "platform": "windows"})
        self.assertEqual(bad_platform.status_code, 422, bad_platform.text)

    def test_register_upsert_reassign_and_unregister(self) -> None:
        url = "/api/v1/notifications/device-tokens"
        customer_headers = self._headers(self.customer)
        owner_headers = self._headers(self.owner_a)

        first = self.client.post(url, headers=customer_headers, json={"token": VALID_TOKEN, "platform": "android"})
        self.assertEqual(first.status_code, 200, first.text)
        self.assertTrue(first.json()["is_active"])
        self.assertEqual(first.json()["platform"], "android")

        updated = self.client.post(url, headers=customer_headers, json={"token": VALID_TOKEN, "platform": "ios"})
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["platform"], "ios")
        rows = self.db.scalars(select(DeviceToken).where(DeviceToken.token == VALID_TOKEN)).all()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].user_id, self.customer.id)

        # Signing in on the same phone with another account moves the token.
        moved = self.client.post(url, headers=owner_headers, json={"token": VALID_TOKEN, "platform": "ios"})
        self.assertEqual(moved.status_code, 200, moved.text)
        self.db.expire_all()
        row = self.db.scalar(select(DeviceToken).where(DeviceToken.token == VALID_TOKEN))
        self.assertEqual(row.user_id, self.owner_a.id)
        self.assertTrue(row.is_active)

        # The previous account can no longer deactivate a token it does not own.
        ignored = self.client.request("DELETE", url, headers=customer_headers, json={"token": VALID_TOKEN})
        self.assertEqual(ignored.status_code, 204)
        self.db.expire_all()
        self.assertTrue(self.db.scalar(select(DeviceToken).where(DeviceToken.token == VALID_TOKEN)).is_active)

        removed = self.client.request("DELETE", url, headers=owner_headers, json={"token": VALID_TOKEN})
        self.assertEqual(removed.status_code, 204)
        self.db.expire_all()
        row = self.db.scalar(select(DeviceToken).where(DeviceToken.token == VALID_TOKEN))
        self.assertFalse(row.is_active)
        # Idempotent when called again or for an unknown token.
        self.assertEqual(self.client.request("DELETE", url, headers=owner_headers, json={"token": VALID_TOKEN}).status_code, 204)
        self.assertEqual(
            self.client.request("DELETE", url, headers=owner_headers, json={"token": SECOND_TOKEN}).status_code,
            204,
        )


class PushDispatchTests(Phase1ApiFixture):
    def _register(self, user: User, token: str) -> DeviceToken:
        device = DeviceToken(user_id=user.id, token=token, platform="android", is_active=True)
        self.db.add(device)
        self.db.commit()
        return device

    def _session_factory(self):
        return lambda: Session(self.engine, expire_on_commit=False)

    def test_order_event_sends_to_event_recipients_only(self) -> None:
        order = self._ready_order()
        order.delivery_pin = "482913"
        self.db.commit()
        customer_token = self._register(self.customer, VALID_TOKEN)
        vendor_token = self._register(self.owner_a, SECOND_TOKEN)
        response = _Response(payload={"data": [{"status": "ok", "id": "a"}]})

        with mock.patch.object(settings, "PUSH_NOTIFICATIONS_ENABLED", True):
            with mock.patch.object(settings, "RESEND_API_KEY", ""):
                with mock.patch.object(settings, "HUBTEL_SMS_CLIENT_ID", ""):
                    with mock.patch.object(settings, "HUBTEL_SMS_CLIENT_SECRET", ""):
                        with mock.patch.object(notifications, "SessionLocal", self._session_factory()):
                            with mock.patch("app.services.notifications.httpx.post", return_value=response) as post:
                                notifications.notify_order_event(order.id, "accepted")

        post.assert_called_once()
        sent = post.call_args.kwargs["json"]
        by_token = {item["to"]: item for item in sent}
        # "accepted" only goes to the customer; the vendor token is untouched.
        self.assertEqual(set(by_token), {VALID_TOKEN})
        self.assertEqual(by_token[VALID_TOKEN]["title"], "Order accepted")
        self.assertEqual(by_token[VALID_TOKEN]["data"]["order_id"], str(order.id))
        self.assertEqual(by_token[VALID_TOKEN]["data"]["event"], "accepted")
        self.assertNotIn("482913", by_token[VALID_TOKEN]["body"])
        self.db.expire_all()
        self.assertTrue(self.db.get(DeviceToken, customer_token.id).is_active)
        self.assertTrue(self.db.get(DeviceToken, vendor_token.id).is_active)

    def test_unregistered_device_token_is_deactivated(self) -> None:
        order = self._ready_order()
        token = self._register(self.customer, VALID_TOKEN)
        response = _Response(
            payload={
                "data": [
                    {
                        "status": "error",
                        "message": "Device is not registered",
                        "details": {"error": "DeviceNotRegistered"},
                    }
                ]
            }
        )
        with mock.patch.object(settings, "PUSH_NOTIFICATIONS_ENABLED", True):
            with mock.patch.object(notifications, "SessionLocal", self._session_factory()):
                with mock.patch("app.services.notifications.httpx.post", return_value=response) as post:
                    notifications.notify_order_event(order.id, "picked_up")
        post.assert_called_once()
        self.db.expire_all()
        self.assertFalse(self.db.get(DeviceToken, token.id).is_active)

    def test_push_disabled_does_not_call_expo(self) -> None:
        order = self._ready_order()
        self._register(self.customer, VALID_TOKEN)
        with mock.patch.object(settings, "PUSH_NOTIFICATIONS_ENABLED", False):
            with mock.patch.object(notifications, "SessionLocal", self._session_factory()):
                with mock.patch("app.services.notifications.httpx.post") as post:
                    notifications.notify_order_event(order.id, "accepted")
        post.assert_not_called()

    def test_rider_assignment_pushes_customer_and_assigned_rider(self) -> None:
        order = self._ready_order()
        order.rider_id = self.partner.id
        order.status = OrderStatus.RIDER_ASSIGNED
        self.db.commit()
        customer_token = self._register(self.customer, VALID_TOKEN)
        rider_token = self._register(self.partner, SECOND_TOKEN)

        response = _Response(payload={"data": [{"status": "ok"}, {"status": "ok"}]})

        with mock.patch.object(settings, "PUSH_NOTIFICATIONS_ENABLED", True):
            with mock.patch.object(notifications, "SessionLocal", self._session_factory()):
                with mock.patch("app.services.notifications.httpx.post", return_value=response) as post:
                    notifications.notify_order_event(order.id, "rider_assigned")

        post.assert_called_once()
        sent = post.call_args.kwargs["json"]
        by_token = {item["to"]: item for item in sent}
        self.assertEqual(set(by_token), {VALID_TOKEN, SECOND_TOKEN})
        self.assertEqual(by_token[SECOND_TOKEN]["title"], "New delivery job")
        self.assertEqual(by_token[SECOND_TOKEN]["data"]["audience"], "rider")
        self.assertEqual(by_token[VALID_TOKEN]["data"]["audience"], "customer")
        self.assertTrue(customer_token.is_active)
        self.assertTrue(rider_token.is_active)
