from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import FileResponse

from app.services import media_service

router = APIRouter(prefix="/media", tags=["media"])


@router.get("/products/{vendor_id}/{filename}")
def get_product_image(vendor_id: uuid.UUID, filename: str) -> FileResponse:
    try:
        path = media_service.product_media_path(vendor_id, filename)
    except media_service.MediaError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found") from exc
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found")
    return FileResponse(
        path,
        media_type="image/webp",
        filename=filename,
        content_disposition_type="inline",
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'",
        },
    )
