from __future__ import annotations

import re
import time
import uuid
from dataclasses import dataclass
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.product import Product
from app.services import file_security

PRODUCT_MEDIA_URL_PREFIX = "/api/v1/media/products/"
_FILENAME_RE = re.compile(r"^[0-9a-f]{32}\.webp$")
_ORPHAN_MAX_AGE_SECONDS = 24 * 60 * 60


class MediaError(ValueError):
    def __init__(self, message: str, *, status_code: int = 400):
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class SavedProductImage:
    url: str
    width: int
    height: int
    size_bytes: int


def media_root() -> Path:
    configured = (settings.VENDOR_MEDIA_DIR or "").strip()
    if configured:
        return Path(configured).resolve()
    # Render mounts its persistent disk at /var/data. Use it automatically in
    # production if VENDOR_MEDIA_DIR was not explicitly configured.
    if settings.is_production and Path("/var/data").is_dir():
        return Path("/var/data/product-media").resolve()
    return Path("./private_vendor_media").resolve()


def _vendor_dir(vendor_id: uuid.UUID) -> Path:
    root = media_root()
    path = (root / str(vendor_id)).resolve()
    try:
        path.relative_to(root)
    except ValueError as exc:
        raise MediaError("Invalid image reference", status_code=404) from exc
    return path


def product_media_path(vendor_id: uuid.UUID, filename: str) -> Path:
    if not _FILENAME_RE.fullmatch(filename):
        raise MediaError("Image not found", status_code=404)
    root = media_root()
    path = (root / str(vendor_id) / filename).resolve()
    try:
        path.relative_to(root)
    except ValueError as exc:
        raise MediaError("Image not found", status_code=404) from exc
    return path


def is_vendor_product_image_url(url: str | None, vendor_id: uuid.UUID) -> bool:
    if not url or not url.startswith(PRODUCT_MEDIA_URL_PREFIX):
        return False
    parts = url[len(PRODUCT_MEDIA_URL_PREFIX):].split("/")
    if len(parts) != 2:
        return False
    try:
        owner_id = uuid.UUID(parts[0])
    except ValueError:
        return False
    return owner_id == vendor_id and bool(_FILENAME_RE.fullmatch(parts[1]))


def managed_product_image_file(url: str | None, vendor_id: uuid.UUID) -> Path | None:
    if not is_vendor_product_image_url(url, vendor_id):
        return None
    filename = url.rsplit("/", 1)[-1]  # type: ignore[union-attr]
    try:
        return product_media_path(vendor_id, filename)
    except MediaError:
        return None


def _quota_used(vendor_dir: Path) -> int:
    if not vendor_dir.exists():
        return 0
    total = 0
    for path in vendor_dir.glob("*.webp"):
        try:
            if path.is_file():
                total += path.stat().st_size
        except OSError:
            continue
    return total


def _prune_old_orphans(db: Session, vendor_id: uuid.UUID, vendor_dir: Path) -> None:
    if not vendor_dir.exists():
        return
    referenced = set(
        db.scalars(
            select(Product.image_url).where(
                Product.image_url.like(f"{PRODUCT_MEDIA_URL_PREFIX}{vendor_id}/%")
            )
        ).all()
    )
    cutoff = time.time() - _ORPHAN_MAX_AGE_SECONDS
    for path in vendor_dir.glob("*.webp"):
        url = f"{PRODUCT_MEDIA_URL_PREFIX}{vendor_id}/{path.name}"
        try:
            if url not in referenced and path.stat().st_mtime < cutoff:
                path.unlink(missing_ok=True)
        except OSError:
            continue


async def save_product_image(
    db: Session,
    *,
    vendor_id: uuid.UUID,
    upload: UploadFile,
) -> SavedProductImage:
    max_bytes = settings.VENDOR_MEDIA_MAX_BYTES
    content = await upload.read(max_bytes + 1)
    if not content:
        raise MediaError("Choose an image to upload")
    if len(content) > max_bytes:
        limit_mb = max_bytes // (1024 * 1024)
        raise MediaError(f"Image exceeds the {limit_mb} MB limit", status_code=413)
    try:
        processed = file_security.sanitize_image(
            content,
            max_bytes=max_bytes,
            max_dimension=settings.VENDOR_MEDIA_MAX_DIMENSION,
            force_format="WEBP",
            output_quality=settings.VENDOR_MEDIA_IMAGE_QUALITY,
        )
    except file_security.UploadSecurityError as exc:
        raise MediaError(str(exc), status_code=400) from exc

    vendor_dir = _vendor_dir(vendor_id)
    _prune_old_orphans(db, vendor_id, vendor_dir)
    if _quota_used(vendor_dir) + len(processed.content) > settings.VENDOR_MEDIA_QUOTA_BYTES:
        raise MediaError(
            "Product image storage limit reached. Remove or replace older listing images and try again.",
            status_code=413,
        )

    filename = f"{uuid.uuid4().hex}.webp"
    path = product_media_path(vendor_id, filename)
    try:
        vendor_dir.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as stored_file:
            stored_file.write(processed.content)
    except OSError as exc:
        raise MediaError("Image storage is unavailable", status_code=503) from exc
    url = f"{PRODUCT_MEDIA_URL_PREFIX}{vendor_id}/{filename}"
    return SavedProductImage(
        url=url,
        width=processed.width,
        height=processed.height,
        size_bytes=len(processed.content),
    )


def delete_product_image(
    db: Session,
    *,
    vendor_id: uuid.UUID,
    url: str | None,
    exclude_product_id: uuid.UUID | None = None,
) -> None:
    if not is_vendor_product_image_url(url, vendor_id):
        return
    stmt = select(Product.id).where(Product.image_url == url)
    if exclude_product_id is not None:
        stmt = stmt.where(Product.id != exclude_product_id)
    if db.scalar(stmt) is not None:
        return
    path = managed_product_image_file(url, vendor_id)
    if not path:
        return
    try:
        path.unlink(missing_ok=True)
    except OSError:
        pass
