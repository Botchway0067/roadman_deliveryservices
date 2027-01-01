from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException, Response, status
from fastapi.responses import FileResponse

from app.services import media_service

router = APIRouter(prefix="/media", tags=["media"])

MEDIA_HEADERS = {
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'",
}


@router.get("/products/{vendor_id}/{filename}")
def get_product_image(vendor_id: uuid.UUID, filename: str) -> Response:
    if media_service.supabase_storage_enabled():
        try:
            content = media_service.download_product_image(vendor_id, filename)
        except media_service.MediaError as exc:
            detail = "Image not found" if exc.status_code == 404 else str(exc)
            raise HTTPException(status_code=exc.status_code, detail=detail) from exc
        return Response(
            content=content,
            media_type="image/webp",
            headers={
                **MEDIA_HEADERS,
                "Content-Disposition": f'inline; filename="{filename}"',
            },
        )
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
        headers=MEDIA_HEADERS,
    )
