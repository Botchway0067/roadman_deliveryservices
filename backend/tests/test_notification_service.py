import unittest
import uuid
from unittest import mock

import app.main  # noqa: F401  (registers every model with the mapper registry)
from app.models.enums import PaymentMethod
from app.models.order import Order
from app.models.user import User
from app.models.vendor import Vendor
from app.services import notifications


class PhoneNormalizationTests(unittest.TestCase):
    def test_normalizes_ghana_numbers(self) -> None:
        self.assertEqual(notifications.normalize_phone("024 123 4567"), "233241234567")
        self.assertEqual(notifications.normalize_phone("+233241234567"), "233241234567")
        self.assertEqual(notifications.normalize_phone("233241234567"), "233241234567")
        self.assertEqual(notifications.normalize_phone("241234567"), "233241234567")
        self.assertEqual(notifications.normalize_phone("00233241234567"), "233241234567")

    def test_rejects_invalid_numbers(self) -> None:
        self.assertIsNone(notifications.normalize_phone(None))
        self.assertIsNone(notifications.normalize_phone(""))
        self.assertIsNone(notifications.normalize_phone("12345"))
        self.assertIsNone(notifications.normalize_phone("23324"))


class OrderNotificationContentTests(unittest.TestCase):
    def _order(self) -> Order:
        customer = User(
            id=uuid.uuid4(),
            email="customer@example.com",
            full_name="Ama",
            phone="0241234567",
            hashed_password="x",
        )
        owner = User(
            id=uuid.uuid4(),
            email="vendor@example.com",
            full_name="Kofi",
            phone="0201234567",
            hashed_password="x",
        )
        vendor = Vendor(id=uuid.uuid4(), owner_id=owner.id, name="Ama Foods", slug="ama-foods")
        vendor.owner = owner
        order = Order(
            id=uuid.uuid4(),
            customer_id=customer.id,
            vendor_id=vendor.id,
            total_pesewas=12500,
            payment_method=PaymentMethod.CASH,
            pickup_address="Osu, Accra",
        )
        order.customer = customer
        order.vendor = vendor
        return order

    def test_placed_notifies_customer_and_vendor(self) -> None:
        notes = notifications._order_notifications(self._order(), None, "placed")
        audiences = {note.audience for note in notes}
        self.assertEqual(audiences, {"customer", "vendor"})
        for note in notes:
            self.assertTrue(note.email)
            self.assertTrue(note.body)
            self.assertIn("GHS 125.00", note.body)

    def test_unknown_event_has_no_notifications(self) -> None:
        self.assertEqual(notifications._order_notifications(self._order(), None, "noop"), [])


class DisabledProvidersTests(unittest.TestCase):
    def test_email_is_skipped_without_api_key(self) -> None:
        with mock.patch.object(notifications.settings, "RESEND_API_KEY", ""):
            with mock.patch("app.services.notifications.httpx.post") as post:
                sent = notifications.send_email(
                    to="customer@example.com", subject="Test", html_body="<p>Test</p>"
                )
        self.assertFalse(sent)
        post.assert_not_called()

    def test_sms_is_skipped_without_credentials(self) -> None:
        with mock.patch.object(notifications.settings, "HUBTEL_SMS_CLIENT_ID", ""):
            with mock.patch.object(notifications.settings, "HUBTEL_SMS_CLIENT_SECRET", ""):
                with mock.patch("app.services.notifications.httpx.post") as post:
                    sent = notifications.send_sms(to="0241234567", content="Test")
        self.assertFalse(sent)
        post.assert_not_called()


if __name__ == "__main__":
    unittest.main()
