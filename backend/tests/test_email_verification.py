import unittest
import uuid
from datetime import timedelta
from types import SimpleNamespace
from unittest import mock

from app.core.config import settings
from app.core.security import hash_password
from app.models.base import utcnow
from app.models.enums import UserRole, VendorCategory
from app.models.vendor import Vendor
from app.services import email_verification_service, notifications
from test_phase1_regressions import Phase1ApiFixture, _make_user


class EmailTemplateTests(unittest.TestCase):
    def _sent(self, fn, **kwargs):
        with mock.patch.object(notifications, "send_email", return_value=True) as send:
            result = fn(**kwargs)
        self.assertTrue(result)
        send.assert_called_once()
        call = send.call_args.kwargs
        return call

    def test_welcome_emails_are_role_specific_and_branded(self) -> None:
        customer = self._sent(
            notifications.send_welcome_email,
            to="ama@example.com",
            full_name="Ama Mensah",
            role="customer",
        )
        self.assertIn("Welcome to RoadMan", customer["subject"])
        self.assertIn("Start shopping", customer["html_body"])
        self.assertIn("RoadMan ", customer["html_body"])

        rider = self._sent(
            notifications.send_welcome_email,
            to="kwame@example.com",
            full_name="Kwame Asante",
            role="rider",
        )
        self.assertIn("rider", rider["html_body"].lower())
        self.assertIn("Open rider workspace", rider["html_body"])

        vendor = self._sent(
            notifications.send_welcome_email,
            to="kofi@example.com",
            full_name="Kofi Boateng",
            role="vendor",
            business_name="Kofi's <Kitchen>",
        )
        self.assertIn("Kofi&#x27;s &lt;Kitchen&gt;", vendor["html_body"])
        self.assertIn("Open vendor workspace", vendor["html_body"])

    def test_application_and_review_emails_include_status_and_notes(self) -> None:
        rider = self._sent(
            notifications.send_rider_application_submitted,
            to="rider@example.com",
            full_name="Yaw Owusu",
        )
        self.assertIn("rider application", rider["subject"].lower())

        vendor = self._sent(
            notifications.send_vendor_application_submitted,
            to="vendor@example.com",
            full_name="Esi Store",
            business_name="Esi Mart",
        )
        self.assertIn("Esi Mart", vendor["html_body"])

        document = self._sent(
            notifications.send_verification_document_reviewed,
            to="rider@example.com",
            full_name="Yaw Owusu",
            kind_label="Ghana Card (front)",
            approved=False,
            note="Photo is blurry",
            role="rider",
        )
        self.assertIn("Photo is blurry", document["html_body"])
        self.assertIn("Open verification panel", document["html_body"])

        vendor_status = self._sent(
            notifications.send_vendor_verification_update,
            to="vendor@example.com",
            full_name="Esi Store",
            vendor_name="Esi Mart",
            approved=True,
        )
        self.assertIn("approved", vendor_status["subject"].lower())

        account = self._sent(
            notifications.send_partner_account_update,
            to="rider@example.com",
            full_name="Yaw Owusu",
            approved=True,
        )
        self.assertIn("approved", account["subject"].lower())

        mode = self._sent(
            notifications.send_partner_mode_update,
            to="rider@example.com",
            full_name="Yaw Owusu",
            mode="moto",
            approved=False,
            note="Licence expired",
        )
        self.assertIn("Licence expired", mode["html_body"])
        self.assertIn("Moto", mode["subject"])

    def test_verification_and_password_emails(self) -> None:
        code_mail = self._sent(
            notifications.send_email_verification_code,
            to="user@example.com",
            full_name="Ama Mensah",
            code="123456",
            expires_minutes=10,
        )
        self.assertIn("123456", code_mail["html_body"])
        self.assertIn("Never share", code_mail["html_body"])

        reset_mail = self._sent(
            notifications.send_password_reset_email,
            to="user@example.com",
            full_name="Ama Mensah",
            reset_url="https://roadman.test/reset-password?token=abc",
            expires_minutes=30,
        )
        self.assertIn("reset-password?token=abc", reset_mail["html_body"])
        self.assertIn("30 minutes", reset_mail["html_body"])

        changed = self._sent(
            notifications.send_password_changed_email,
            to="user@example.com",
            full_name="Ama Mensah",
        )
        self.assertIn("password changed", changed["subject"].lower())

    def test_email_send_failure_is_swallowed(self) -> None:
        with mock.patch.object(notifications, "send_email", side_effect=RuntimeError("boom")):
            self.assertFalse(
                notifications.send_welcome_email(
                    to="user@example.com", full_name="Ama", role="customer"
                )
            )


class EmailVerificationGateTests(unittest.TestCase):
    def test_legacy_phone_passes_until_email_flag_enabled(self) -> None:
        legacy = SimpleNamespace(email_verified_at=None, phone_verified_at=utcnow())
        fresh = SimpleNamespace(email_verified_at=None, phone_verified_at=None)
        verified = SimpleNamespace(email_verified_at=utcnow(), phone_verified_at=None)

        with mock.patch.object(settings, "REQUIRE_EMAIL_VERIFICATION", False):
            email_verification_service.require_contact_verification(legacy)
            email_verification_service.require_contact_verification(verified)
            with self.assertRaises(email_verification_service.EmailVerificationError) as raised:
                email_verification_service.require_contact_verification(fresh)
            self.assertEqual(raised.exception.status_code, 403)

        with mock.patch.object(settings, "REQUIRE_EMAIL_VERIFICATION", True):
            with self.assertRaises(email_verification_service.EmailVerificationError):
                email_verification_service.require_contact_verification(legacy)
            email_verification_service.require_contact_verification(verified)


class EmailVerificationApiTests(Phase1ApiFixture):
    def test_email_otp_flow_verifies_account(self) -> None:
        target = _make_user(self.db, "email-otp@example.com", UserRole.CUSTOMER)
        target.is_verified = True
        self.db.commit()
        headers = self._headers(target)
        captured: dict[str, str] = {}

        def fake_send(**kwargs):
            captured["code"] = kwargs["code"]
            return True

        self.assertEqual(
            self.client.post("/api/v1/auth/email/send-otp").status_code, 401
        )
        with mock.patch.object(
            notifications, "send_email_verification_code", side_effect=fake_send
        ):
            response = self.client.post("/api/v1/auth/email/send-otp", headers=headers)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIsNone(response.json()["dev_code"])
        self.assertEqual(len(captured["code"]), 6)

        wrong = self.client.post(
            "/api/v1/auth/email/verify-otp",
            headers=headers,
            json={"code": "000000" if captured["code"] != "000000" else "111111"},
        )
        self.assertEqual(wrong.status_code, 400)

        verified = self.client.post(
            "/api/v1/auth/email/verify-otp",
            headers=headers,
            json={"code": captured["code"]},
        )
        self.assertEqual(verified.status_code, 200, verified.text)
        payload = verified.json()
        self.assertTrue(payload["email_verified"])
        self.assertIsNotNone(payload["email_verified_at"])

        me = self.client.get("/api/v1/auth/me", headers=headers)
        self.assertTrue(me.json()["email_verified"])

        with mock.patch.object(
            notifications, "send_email_verification_code", return_value=True
        ):
            already = self.client.post("/api/v1/auth/email/send-otp", headers=headers)
        self.assertEqual(already.status_code, 400)

    def test_dev_fallback_returns_code_and_production_fails_cleanly(self) -> None:
        target = _make_user(self.db, "email-dev@example.com", UserRole.CUSTOMER)
        self.db.commit()
        headers = self._headers(target)

        with mock.patch.object(
            notifications, "send_email_verification_code", return_value=False
        ):
            response = self.client.post("/api/v1/auth/email/send-otp", headers=headers)
        self.assertEqual(response.status_code, 200, response.text)
        dev_code = response.json()["dev_code"]
        self.assertRegex(dev_code, r"^\d{6}$")
        verified = self.client.post(
            "/api/v1/auth/email/verify-otp",
            headers=headers,
            json={"code": dev_code},
        )
        self.assertEqual(verified.status_code, 200, verified.text)

        target2 = _make_user(self.db, "email-prod@example.com", UserRole.CUSTOMER)
        self.db.commit()
        with (
            mock.patch.object(settings, "ENV", "production"),
            mock.patch.object(
                notifications, "send_email_verification_code", return_value=False
            ),
        ):
            failed = self.client.post(
                "/api/v1/auth/email/send-otp", headers=self._headers(target2)
            )
        self.assertEqual(failed.status_code, 503)
        self.db.refresh(target2)
        self.assertIsNone(target2.email_otp_sent_at)

    def test_email_otp_resend_cooldown(self) -> None:
        target = _make_user(self.db, "email-cool@example.com", UserRole.CUSTOMER)
        self.db.commit()
        headers = self._headers(target)
        with mock.patch.object(
            notifications, "send_email_verification_code", return_value=True
        ):
            first = self.client.post("/api/v1/auth/email/send-otp", headers=headers)
            second = self.client.post("/api/v1/auth/email/send-otp", headers=headers)
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(second.status_code, 429)
        self.assertIn("Retry-After", second.headers)

    def test_admin_can_verify_and_unverify_email(self) -> None:
        admin = _make_user(self.db, "email-admin@example.com", UserRole.ADMIN)
        target = _make_user(self.db, "email-target@example.com", UserRole.CUSTOMER)
        self.db.commit()
        url = f"/api/v1/admin/users/{target.id}/email-verification"

        self.assertEqual(
            self.client.patch(url, json={"is_verified": True}).status_code, 401
        )
        self.assertEqual(
            self.client.patch(
                url, headers=self._headers(self.customer), json={"is_verified": True}
            ).status_code,
            403,
        )
        response = self.client.patch(
            url, headers=self._headers(admin), json={"is_verified": True}
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(response.json()["email_verified"])
        self.db.refresh(target)
        self.assertIsNotNone(target.email_verified_at)

        response = self.client.patch(
            url, headers=self._headers(admin), json={"is_verified": False}
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertFalse(response.json()["email_verified"])
        self.db.refresh(target)
        self.assertIsNone(target.email_verified_at)

    def test_register_sends_welcome_email(self) -> None:
        with mock.patch.object(notifications, "send_welcome_email") as welcome:
            response = self.client.post(
                "/api/v1/auth/register",
                json={
                    "email": "welcome-new@example.com",
                    "full_name": "New Shopper",
                    "password": "StrongPass123!",
                    "role": "customer",
                },
            )
        self.assertEqual(response.status_code, 201, response.text)
        welcome.assert_called_once()
        kwargs = welcome.call_args.kwargs
        self.assertEqual(kwargs["to"], "welcome-new@example.com")
        self.assertEqual(kwargs["role"], "customer")


class PasswordResetApiTests(Phase1ApiFixture):
    def test_forgot_and_reset_password_flow(self) -> None:
        user = _make_user(self.db, "reset-user@example.com", UserRole.CUSTOMER)
        user.hashed_password = hash_password("OldPassword123!")
        self.db.commit()
        sent: dict[str, str] = {}

        def fake_reset_email(**kwargs):
            sent.update(kwargs)
            return True

        with (
            mock.patch.object(settings, "RESEND_API_KEY", ""),
            mock.patch.object(
                notifications, "send_password_reset_email", side_effect=fake_reset_email
            ),
        ):
            response = self.client.post(
                "/api/v1/auth/password/forgot",
                json={"email": "reset-user@example.com"},
            )
        self.assertEqual(response.status_code, 202, response.text)
        token = response.json()["dev_token"]
        self.assertTrue(token)
        self.assertIn("reset-password?token=", sent["reset_url"])
        self.assertEqual(sent["expires_minutes"], 30)

        self.db.refresh(user)
        self.assertNotEqual(user.password_reset_token_hash, token)
        self.assertIsNotNone(user.password_reset_expires_at)

        with mock.patch.object(notifications, "send_password_changed_email") as changed:
            reset = self.client.post(
                "/api/v1/auth/password/reset",
                json={"token": token, "new_password": "NewPassword456!"},
            )
        self.assertEqual(reset.status_code, 200, reset.text)
        changed.assert_called_once_with(
            to="reset-user@example.com", full_name=user.full_name
        )

        old_login = self.client.post(
            "/api/v1/auth/login",
            json={"email": "reset-user@example.com", "password": "OldPassword123!"},
        )
        self.assertEqual(old_login.status_code, 401)
        new_login = self.client.post(
            "/api/v1/auth/login",
            json={"email": "reset-user@example.com", "password": "NewPassword456!"},
        )
        self.assertEqual(new_login.status_code, 200, new_login.text)

        replay = self.client.post(
            "/api/v1/auth/password/reset",
            json={"token": token, "new_password": "AnotherPassword789!"},
        )
        self.assertEqual(replay.status_code, 400)

    def test_unknown_email_and_expired_token_are_safe(self) -> None:
        with mock.patch.object(notifications, "send_password_reset_email") as send:
            response = self.client.post(
                "/api/v1/auth/password/forgot",
                json={"email": "nobody@example.com"},
            )
        self.assertEqual(response.status_code, 202)
        self.assertIsNone(response.json()["dev_token"])
        send.assert_not_called()

        user = _make_user(self.db, "expired-reset@example.com", UserRole.CUSTOMER)
        user.hashed_password = hash_password("OldPassword123!")
        self.db.commit()
        with (
            mock.patch.object(settings, "RESEND_API_KEY", ""),
            mock.patch.object(
                notifications, "send_password_reset_email", return_value=True
            ),
        ):
            forgot = self.client.post(
                "/api/v1/auth/password/forgot",
                json={"email": "expired-reset@example.com"},
            )
        token = forgot.json()["dev_token"]
        user.password_reset_expires_at = utcnow() - timedelta(minutes=1)
        self.db.commit()
        expired = self.client.post(
            "/api/v1/auth/password/reset",
            json={"token": token, "new_password": "NewPassword456!"},
        )
        self.assertEqual(expired.status_code, 400)


class LifecycleHookTests(Phase1ApiFixture):
    def test_rider_onboarding_sends_application_email_once(self) -> None:
        rider = _make_user(self.db, "apply-rider@example.com", UserRole.RIDER)
        self.db.commit()
        payload = {
            "vehicle_type": "Motorcycle",
            "plate_number": "GT-9999-26",
            "building_reference": "alpha-shop-building",
            "compound_name": "Alpha",
            "active_mode": "moto",
            "modes": [
                {
                    "mode": "moto",
                    "max_weight_kg": 25,
                    "max_item_count": 20,
                    "allowed_package_sizes": ["small", "medium"],
                }
            ],
        }
        with mock.patch.object(
            notifications, "send_rider_application_submitted"
        ) as submitted:
            first = self.client.patch(
                "/api/v1/rider/profile/onboarding",
                headers=self._headers(rider),
                json=payload,
            )
            second = self.client.patch(
                "/api/v1/rider/profile/onboarding",
                headers=self._headers(rider),
                json=payload,
            )
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(second.status_code, 200, second.text)
        submitted.assert_called_once()
        self.assertEqual(submitted.call_args.kwargs["to"], "apply-rider@example.com")
        self.db.refresh(rider)
        self.assertIsNotNone(rider.application_submitted_at)

    def test_vendor_profile_update_sends_application_email(self) -> None:
        owner = _make_user(self.db, "apply-vendor@example.com", UserRole.VENDOR)
        vendor = Vendor(
            owner_id=owner.id,
            name="Apply Store",
            category=VendorCategory.FOOD.value,
            slug="apply-store",
            is_active=True,
            is_verified=False,
        )
        self.db.add(vendor)
        self.db.commit()
        with mock.patch.object(
            notifications, "send_vendor_application_submitted"
        ) as submitted:
            response = self.client.patch(
                "/api/v1/vendor/profile",
                headers=self._headers(owner),
                json={"description": "Fresh local food"},
            )
        self.assertEqual(response.status_code, 200, response.text)
        submitted.assert_called_once()
        self.assertEqual(submitted.call_args.kwargs["business_name"], "Apply Store")

    def test_partner_review_updates_send_emails(self) -> None:
        admin = _make_user(self.db, "hook-admin@example.com", UserRole.ADMIN)
        profile = self.partner_profile
        profile.is_verified = True
        self.partner.is_verified = True
        self.db.commit()

        with mock.patch.object(
            notifications, "send_partner_account_update"
        ) as account_mail:
            response = self.client.patch(
                f"/api/v1/admin/partners/{self.partner.id}/verification",
                headers=self._headers(admin),
                json={"is_verified": False},
            )
        self.assertEqual(response.status_code, 200, response.text)
        account_mail.assert_called_once()
        self.assertFalse(account_mail.call_args.kwargs["approved"])

        with mock.patch.object(
            notifications, "send_partner_mode_update"
        ) as mode_mail:
            response = self.client.patch(
                f"/api/v1/admin/partners/modes/{self.partner_mode.id}",
                headers=self._headers(admin),
                json={"status": "rejected", "note": "Documents unclear"},
            )
        self.assertEqual(response.status_code, 200, response.text)
        mode_mail.assert_called_once()
        self.assertEqual(mode_mail.call_args.kwargs["mode"], "moto")
        self.assertEqual(mode_mail.call_args.kwargs["note"], "Documents unclear")


if __name__ == "__main__":
    unittest.main()
