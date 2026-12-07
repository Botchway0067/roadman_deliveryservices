import unittest
import uuid
from unittest import mock

import app.main  # noqa: F401  (registers every model with the mapper registry)
from app.models.enums import PaymentMethod, UserRole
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
    def test_email_is_skipped_without_api_key_or_smtp(self) -> None:
        with mock.patch.object(notifications.settings, "SMTP_USERNAME", ""):
            with mock.patch.object(notifications.settings, "SMTP_PASSWORD", ""):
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


class AccountEmailContentTests(unittest.TestCase):
    def _user(self, role, name: str = "Ama Mensah") -> User:
        return User(
            id=uuid.uuid4(),
            email="person@example.com",
            full_name=name,
            phone="0241234567",
            hashed_password="x",
            role=role,
        )

    def test_customer_welcome_points_to_marketplace(self) -> None:
        content = notifications._account_email(self._user(UserRole.CUSTOMER), None, "welcome")
        self.assertIsNotNone(content)
        self.assertIn("Welcome", content.subject)
        self.assertTrue(content.cta_url.endswith("/order"))

    def test_vendor_registration_asks_for_documents(self) -> None:
        content = notifications._account_email(self._user(UserRole.VENDOR, "Kofi Boateng"), None, "verification_pending")
        self.assertIsNotNone(content)
        self.assertTrue(content.cta_url.endswith("/vendor"))
        self.assertTrue(any("business registration" in line for line in content.lines))

    def test_rider_registration_asks_for_documents(self) -> None:
        content = notifications._account_email(self._user(UserRole.RIDER, "Kwesi Owusu"), None, "verification_pending")
        self.assertIsNotNone(content)
        self.assertTrue(content.cta_url.endswith("/rider"))
        self.assertTrue(any("Ghana Card" in line for line in content.lines))

    def test_verified_email_is_role_specific(self) -> None:
        rider = notifications._account_email(self._user(UserRole.RIDER, "Kwesi Owusu"), None, "verified")
        vendor = notifications._account_email(self._user(UserRole.VENDOR, "Kofi Boateng"), None, "verified")
        self.assertIn("delivering", rider.subject)
        self.assertIn("orders", vendor.subject)

    def test_customer_gets_no_verification_email(self) -> None:
        self.assertIsNone(
            notifications._account_email(self._user(UserRole.CUSTOMER), None, "verification_pending")
        )


if __name__ == "__main__":
    unittest.main()
