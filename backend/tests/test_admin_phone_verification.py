import unittest

from app.models.enums import UserRole
from test_phase1_regressions import Phase1ApiFixture, _make_user


class AdminPhoneVerificationApiTests(Phase1ApiFixture):
    def test_admin_can_verify_and_unverify_a_phone(self) -> None:
        admin = _make_user(self.db, "phone-admin@example.com", UserRole.ADMIN)
        target = _make_user(self.db, "phone-target@example.com", UserRole.CUSTOMER)
        target.phone = "+233200000099"
        self.db.commit()
        url = f"/api/v1/admin/users/{target.id}/phone-verification"

        self.assertEqual(
            self.client.patch(url, json={"is_verified": True}).status_code,
            401,
        )
        self.assertEqual(
            self.client.patch(
                url,
                headers=self._headers(self.customer),
                json={"is_verified": True},
            ).status_code,
            403,
        )

        response = self.client.patch(
            url,
            headers=self._headers(admin),
            json={"is_verified": True},
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(response.json()["phone_verified"])
        self.db.refresh(target)
        self.assertIsNotNone(target.phone_verified_at)

        response = self.client.patch(
            url,
            headers=self._headers(admin),
            json={"is_verified": False},
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertFalse(response.json()["phone_verified"])
        self.db.refresh(target)
        self.assertIsNone(target.phone_verified_at)

    def test_admin_cannot_verify_phone_when_user_has_none(self) -> None:
        admin = _make_user(self.db, "phone-admin-2@example.com", UserRole.ADMIN)
        target = _make_user(self.db, "phone-less@example.com", UserRole.CUSTOMER)
        self.db.commit()

        response = self.client.patch(
            f"/api/v1/admin/users/{target.id}/phone-verification",
            headers=self._headers(admin),
            json={"is_verified": True},
        )
        self.assertEqual(response.status_code, 400)


if __name__ == "__main__":
    unittest.main()
