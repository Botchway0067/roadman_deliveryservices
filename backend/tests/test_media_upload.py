import asyncio
import io
import json
import struct
import tempfile
import unittest
import uuid
import zlib
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
from PIL import Image
from pypdf import PdfWriter
from pypdf.generic import DictionaryObject, NameObject, TextStringObject
from sqlalchemy.orm import Session
from starlette.datastructures import UploadFile

from app.core.config import settings
from app.core.security import create_access_token
from app.db.session import get_db
from app.main import app
from app.services import file_security, media_service, verification_service
from test_routing import RoutingFixture
from test_phase1_regressions import _image_bytes


def _png_with_declared_size(width: int, height: int) -> bytes:
    def chunk(kind: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + kind
            + data
            + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(b""))
        + chunk(b"IEND", b"")
    )


def _blank_pdf(*, with_javascript: bool = False) -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    if with_javascript:
        writer._root_object[NameObject("/OpenAction")] = DictionaryObject(
            {
                NameObject("/S"): NameObject("/JavaScript"),
                NameObject("/JS"): TextStringObject("app.alert('xss')"),
            }
        )
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


class FileSecurityTests(unittest.TestCase):
    def test_images_are_reencoded_and_payloads_are_stripped(self) -> None:
        original = _image_bytes("JPEG", size=(64, 48)) + b"<html><script>alert(1)</script></html>"
        safe = file_security.sanitize_image(
            original, max_bytes=1_000_000, max_dimension=96, force_format="WEBP"
        )
        self.assertEqual(safe.content_type, "image/webp")
        self.assertEqual(safe.extension, "webp")
        with Image.open(io.BytesIO(safe.content)) as decoded:
            self.assertEqual(decoded.format, "WEBP")
            self.assertEqual(decoded.size, (64, 48))
        self.assertNotIn(b"script", safe.content)
        self.assertNotIn(b"html", safe.content)

    def test_images_are_resized_and_dimension_limits_enforced(self) -> None:
        original = _image_bytes("PNG", size=(300, 150))
        safe = file_security.sanitize_image(original, max_bytes=1_000_000, max_dimension=100)
        self.assertEqual((safe.width, safe.height), (100, 50))
        with self.assertRaises(file_security.UploadSecurityError):
            file_security.sanitize_image(original, max_bytes=1_000_000, max_pixels=100)

    def test_active_or_malformed_images_are_rejected(self) -> None:
        animated = io.BytesIO()
        frames = [Image.new("RGB", (16, 16), color) for color in ((255, 0, 0), (0, 255, 0))]
        frames[0].save(animated, format="WEBP", save_all=True, append_images=frames[1:])
        for content in (
            b"",
            b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
            b"<html><body>not an image</body></html>",
            b"\x89PNG\r\n\x1a\n" + b"fake-png",
            b"GIF89a" + b"\x00" * 32,
            animated.getvalue(),
            _png_with_declared_size(8000, 5000),
            _png_with_declared_size(10000, 10000),
        ):
            with self.subTest(size=len(content)):
                with self.assertRaises(file_security.UploadSecurityError):
                    file_security.sanitize_image(content, max_bytes=1_000_000)

    def test_pdfs_reject_scripts_and_malformed_documents(self) -> None:
        valid = _blank_pdf()
        self.assertEqual(file_security.sanitize_pdf(valid, max_bytes=1_000_000), valid)
        with self.assertRaises(file_security.UploadSecurityError):
            file_security.sanitize_pdf(_blank_pdf(with_javascript=True), max_bytes=1_000_000)
        with self.assertRaises(file_security.UploadSecurityError):
            file_security.sanitize_pdf(b"%PDF-1.4\nnot really a pdf\n%%EOF", max_bytes=1_000_000)
        with self.assertRaises(file_security.UploadSecurityError):
            file_security.sanitize_pdf(valid[:-10], max_bytes=1_000_000)

    def test_verification_document_accepts_clean_images_and_pdfs(self) -> None:
        image = file_security.sanitize_verification_document(
            _image_bytes("PNG") + b"<script>alert(1)</script>", max_bytes=1_000_000
        )
        self.assertEqual(image.content_type, "image/png")
        self.assertNotIn(b"script", image.content)
        pdf = file_security.sanitize_verification_document(
            _blank_pdf(), max_bytes=1_000_000
        )
        self.assertEqual(pdf.content_type, "application/pdf")
        with self.assertRaises(file_security.UploadSecurityError):
            file_security.sanitize_verification_document(
                _blank_pdf(with_javascript=True), max_bytes=1_000_000
            )


class MediaApiTests(RoutingFixture):
    def setUp(self) -> None:
        super().setUp()
        self.client = TestClient(app)
        app.dependency_overrides[get_db] = self._override_db
        self.tempdir = tempfile.TemporaryDirectory()
        self.media_root = Path(self.tempdir.name).resolve()
        self.patchers = [
            patch.object(settings, "VENDOR_MEDIA_DIR", str(self.media_root)),
            patch.object(settings, "VENDOR_MEDIA_MAX_BYTES", 200_000),
            patch.object(settings, "VENDOR_MEDIA_QUOTA_BYTES", 50_000_000),
            patch.object(settings, "SUPABASE_SERVICE_ROLE_KEY", ""),
        ]
        for patcher in self.patchers:
            patcher.start()

    def tearDown(self) -> None:
        for patcher in reversed(self.patchers):
            patcher.stop()
        self.tempdir.cleanup()
        self.client.close()
        app.dependency_overrides.pop(get_db, None)
        super().tearDown()

    def _override_db(self):
        db = Session(self.engine, expire_on_commit=False)
        try:
            yield db
        finally:
            db.close()

    def _headers(self, user) -> dict[str, str]:
        token = create_access_token(str(user.id), user.role.value)
        return {"Authorization": f"Bearer {token}"}

    def _upload(
        self,
        user,
        content: bytes,
        *,
        filename: str = "dish.jpg",
        content_type: str = "image/jpeg",
    ):
        return self.client.post(
            "/api/v1/vendor/products/images",
            headers=self._headers(user),
            files={"image": (filename, content, content_type)},
        )

    def test_vendor_upload_lifecycle_and_public_serving(self) -> None:
        png = _image_bytes("PNG") + b"<script>alert(1)</script>"
        response = self._upload(self.owner_a, png, filename="dish.png", content_type="image/png")
        self.assertEqual(response.status_code, 201, response.text)
        payload = response.json()
        url = payload["url"]
        self.assertTrue(url.startswith(f"/api/v1/media/products/{self.vendor_a.id}/"))
        self.assertRegex(url.rsplit("/", 1)[-1], r"^[0-9a-f]{32}\.webp$")
        self.assertEqual((payload["width"], payload["height"]), (32, 32))
        self.assertGreater(payload["size_bytes"], 0)

        stored = media_service.product_media_path(self.vendor_a.id, url.rsplit("/", 1)[-1])
        self.assertTrue(stored.is_file())
        self.assertTrue(stored.is_relative_to(self.media_root))

        served = self.client.get(url)
        self.assertEqual(served.status_code, 200)
        self.assertEqual(served.headers["content-type"], "image/webp")
        self.assertEqual(served.headers["x-content-type-options"], "nosniff")
        self.assertIn("immutable", served.headers["cache-control"])
        self.assertEqual(served.headers["content-security-policy"], "default-src 'none'")
        self.assertTrue(served.content.startswith(b"RIFF"))
        self.assertEqual(served.content[8:12], b"WEBP")
        self.assertNotIn(b"script", served.content)

        created = self.client.post(
            "/api/v1/vendor/products",
            headers=self._headers(self.owner_a),
            json={
                "name": "Uploaded dish",
                "price_pesewas": 3500,
                "image_url": url,
            },
        )
        self.assertEqual(created.status_code, 201, created.text)
        product = created.json()
        self.assertEqual(product["image_url"], url)

        replacement_response = self._upload(
            self.owner_a,
            _image_bytes("WEBP", color=(10, 120, 200)),
            filename="new.webp",
            content_type="image/webp",
        )
        self.assertEqual(replacement_response.status_code, 201, replacement_response.text)
        replacement_url = replacement_response.json()["url"]
        updated = self.client.patch(
            f"/api/v1/vendor/products/{product['id']}",
            headers=self._headers(self.owner_a),
            json={"image_url": replacement_url},
        )
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertFalse(stored.exists())
        self.assertTrue(
            media_service.product_media_path(
                self.vendor_a.id, replacement_url.rsplit("/", 1)[-1]
            ).is_file()
        )

        other_url = self._upload(self.owner_b, _image_bytes("PNG")).json()["url"]
        self.assertNotEqual(other_url.split("/")[-2], url.split("/")[-2])
        for bad_url in (other_url, "/api/v1/media/products/not-a-vendor/file.webp", "javascript:alert(1)"):
            denied = self.client.patch(
                f"/api/v1/vendor/products/{product['id']}",
                headers=self._headers(self.owner_a),
                json={"image_url": bad_url},
            )
            self.assertIn(denied.status_code, (400, 422), denied.text)
        cross_create = self.client.post(
            "/api/v1/vendor/products",
            headers=self._headers(self.owner_a),
            json={"name": "Stolen image", "price_pesewas": 1000, "image_url": other_url},
        )
        self.assertEqual(cross_create.status_code, 400, cross_create.text)

        self.assertEqual(self.client.get("/api/v1/media/products/%s/%s.webp" % (self.vendor_a.id, uuid.uuid4().hex)).status_code, 404)
        with self.assertRaises(media_service.MediaError):
            media_service.product_media_path(self.vendor_a.id, "../outside.webp")
        with self.assertRaises(media_service.MediaError):
            media_service.product_media_path(self.vendor_a.id, "not-valid.webp")
        self.assertEqual(self.client.post("/api/v1/vendor/products/images").status_code, 401)
        self.assertEqual(self._upload(self.customer, _image_bytes("PNG")).status_code, 403)
        self.assertEqual(self._upload(self.partner, _image_bytes("PNG")).status_code, 403)

    def test_vendor_uploads_use_supabase_bucket_when_configured(self) -> None:
        objects: dict[str, bytes] = {}
        requests: list[tuple[str, str]] = []
        bucket_prefix = "/storage/v1/object/RoadMan%20Delivery/"

        def handler(request: httpx.Request) -> httpx.Response:
            raw = request.url.raw_path.decode()
            requests.append((request.method, raw))
            self.assertEqual(request.headers.get("authorization"), "Bearer test-service-key")
            self.assertEqual(request.headers.get("apikey"), "test-service-key")
            if request.method == "POST" and "/storage/v1/object/list/" in raw:
                entries = [
                    {"name": key.rsplit("/", 1)[-1], "metadata": {"size": len(body)}}
                    for key, body in objects.items()
                    if key.startswith(f"products/{self.vendor_a.id}/")
                ]
                return httpx.Response(200, json=entries)
            if request.method == "POST" and bucket_prefix in raw:
                key = raw.split(bucket_prefix, 1)[1]
                self.assertEqual(request.headers.get("content-type"), "image/webp")
                self.assertEqual(request.headers.get("x-upsert"), "false")
                objects[key] = request.content
                return httpx.Response(200, json={"Key": f"RoadMan Delivery/{key}", "Id": "id"})
            if request.method == "GET" and bucket_prefix in raw:
                key = raw.split(bucket_prefix, 1)[1]
                if key in objects:
                    return httpx.Response(200, content=objects[key])
                return httpx.Response(404, json={"message": "not found"})
            if request.method == "HEAD" and bucket_prefix in raw:
                key = raw.split(bucket_prefix, 1)[1]
                if key in objects:
                    return httpx.Response(200, headers={"content-length": str(len(objects[key]))})
                return httpx.Response(404)
            if request.method == "DELETE" and raw.endswith("/storage/v1/object/RoadMan%20Delivery"):
                payload = request.read().decode()
                self.assertIn(f'"prefixes":["products/{self.vendor_a.id}/', payload.replace(" ", ""))
                for prefix in json.loads(payload)["prefixes"]:
                    objects.pop(prefix, None)
                return httpx.Response(200, json=[])
            return httpx.Response(500, json={"message": "unexpected"})

        def sync_client() -> httpx.Client:
            return httpx.Client(transport=httpx.MockTransport(handler))

        def async_client() -> httpx.AsyncClient:
            return httpx.AsyncClient(transport=httpx.MockTransport(handler))

        with (
            patch.object(settings, "SUPABASE_URL", "https://example.supabase.co/storage/v1"),
            patch.object(settings, "SUPABASE_SERVICE_ROLE_KEY", "test-service-key"),
            patch.object(settings, "SUPABASE_STORAGE_BUCKET", "RoadMan Delivery"),
            patch.object(media_service, "_storage_client", sync_client),
            patch.object(media_service, "_storage_async_client", async_client),
        ):
            response = self._upload(self.owner_a, _image_bytes("JPEG"))
            self.assertEqual(response.status_code, 201, response.text)
            url = response.json()["url"]
            filename = url.rsplit("/", 1)[-1]
            key = f"products/{self.vendor_a.id}/{filename}"
            self.assertIn(key, objects)
            self.assertTrue(objects[key].startswith(b"RIFF"))
            self.assertFalse((self.media_root / str(self.vendor_a.id) / filename).exists())

            served = self.client.get(url)
            self.assertEqual(served.status_code, 200, served.text)
            self.assertEqual(served.headers["content-type"], "image/webp")
            self.assertEqual(served.headers["x-content-type-options"], "nosniff")
            self.assertIn("immutable", served.headers["cache-control"])
            self.assertEqual(served.headers["content-security-policy"], "default-src 'none'")
            self.assertTrue(served.content.startswith(b"RIFF"))

            created = self.client.post(
                "/api/v1/vendor/products",
                headers=self._headers(self.owner_a),
                json={"name": "Cloud dish", "price_pesewas": 3200, "image_url": url},
            )
            self.assertEqual(created.status_code, 201, created.text)
            product_id = created.json()["id"]
            replacement = self._upload(
                self.owner_a, _image_bytes("WEBP", color=(12, 120, 200)), filename="new.webp", content_type="image/webp"
            )
            self.assertEqual(replacement.status_code, 201, replacement.text)
            replacement_url = replacement.json()["url"]
            replaced_key = f"products/{self.vendor_a.id}/{replacement_url.rsplit('/', 1)[-1]}"
            updated = self.client.patch(
                f"/api/v1/vendor/products/{product_id}",
                headers=self._headers(self.owner_a),
                json={"image_url": replacement_url},
            )
            self.assertEqual(updated.status_code, 200, updated.text)
            self.assertNotIn(key, objects)
            self.assertIn(replaced_key, objects)

            missing = self.client.get(
                f"/api/v1/media/products/{self.vendor_a.id}/{'a' * 32}.webp"
            )
            self.assertEqual(missing.status_code, 404, missing.text)
            self.assertTrue(any(method == "DELETE" for method, _ in requests))

    def test_spoofed_or_malicious_uploads_are_rejected_or_reencoded(self) -> None:
        for filename, content_type, content in (
            ("evil.jpg", "image/jpeg", b"<html><script>alert(1)</script></html>"),
            ("evil.png", "image/png", b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"),
            ("fake.png", "image/png", b"\x89PNG\r\n\x1a\n" + b"payload"),
            ("doc.pdf", "application/pdf", _blank_pdf()),
            ("empty.png", "image/png", b""),
            ("bomb.png", "image/png", _png_with_declared_size(8000, 5000)),
        ):
            with self.subTest(filename=filename):
                response = self._upload(
                    self.owner_a, content, filename=filename, content_type=content_type
                )
                self.assertEqual(response.status_code, 400, response.text)

        spoofed = self._upload(
            self.owner_a,
            _image_bytes("JPEG"),
            filename="payload.html",
            content_type="text/html",
        )
        self.assertEqual(spoofed.status_code, 201, spoofed.text)
        spoofed_url = spoofed.json()["url"]
        self.assertTrue(spoofed_url.endswith(".webp"))
        self.assertNotIn("payload.html", spoofed_url)
        served = self.client.get(spoofed_url)
        self.assertEqual(served.status_code, 200)
        self.assertEqual(served.headers["content-type"], "image/webp")

        with patch.object(settings, "VENDOR_MEDIA_MAX_BYTES", 256):
            oversized = self._upload(self.owner_b, b"\x00" * 512, filename="large.png", content_type="image/png")
            self.assertEqual(oversized.status_code, 413, oversized.text)
        with patch.object(settings, "VENDOR_MEDIA_QUOTA_BYTES", 1):
            over_quota = self._upload(self.owner_b, _image_bytes("PNG"), filename="quota.png", content_type="image/png")
            self.assertEqual(over_quota.status_code, 413, over_quota.text)

    def test_verification_documents_are_sanitized_before_storage(self) -> None:
        with tempfile.TemporaryDirectory() as verification_dir:
            with patch.object(settings, "VERIFICATION_DOCUMENT_DIR", verification_dir), patch.object(
                settings, "VERIFICATION_DOCUMENT_MAX_BYTES", 1_000_000
            ):
                image_upload = UploadFile(
                    filename="id.png",
                    file=io.BytesIO(_image_bytes("PNG") + b"<script>alert(1)</script>"),
                )
                document = asyncio.run(
                    verification_service.save_document(
                        self.db,
                        user=self.owner_a,
                        kind="business_registration",
                        upload=image_upload,
                    )
                )
                self.assertEqual(document.content_type, "image/png")
                stored_path = verification_service.document_path(document.file_key)
                stored = stored_path.read_bytes()
                self.assertNotIn(b"script", stored)
                with Image.open(io.BytesIO(stored)) as decoded:
                    self.assertEqual(decoded.format, "PNG")
                self.assertEqual(document.size_bytes, len(stored))

                pdf_upload = UploadFile(filename="registration.pdf", file=io.BytesIO(_blank_pdf()))
                pdf_document = asyncio.run(
                    verification_service.save_document(
                        self.db,
                        user=self.owner_a,
                        kind="business_registration",
                        upload=pdf_upload,
                    )
                )
                self.assertEqual(pdf_document.content_type, "application/pdf")
                self.assertTrue(verification_service.document_path(pdf_document.file_key).read_bytes().startswith(b"%PDF-"))

                for filename, content in (
                    ("evil.png", b"<html><script>alert(1)</script></html>"),
                    ("script.pdf", _blank_pdf(with_javascript=True)),
                ):
                    with self.subTest(filename=filename):
                        bad_upload = UploadFile(filename=filename, file=io.BytesIO(content))
                        with self.assertRaises(verification_service.VerificationError):
                            asyncio.run(
                                verification_service.save_document(
                                    self.db,
                                    user=self.owner_a,
                                    kind="business_registration",
                                    upload=bad_upload,
                                )
                            )
