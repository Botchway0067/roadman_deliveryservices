"""Safe processing for user-uploaded files.

Every upload path must go through this module instead of storing raw client
bytes. Images are decoded, bounds-checked, stripped of metadata, and re-encoded
before storage. PDFs are parsed and rejected if they carry active content,
scripts, or embedded files.
"""
from __future__ import annotations

import io
import warnings
from dataclasses import dataclass

from PIL import Image, ImageOps, UnidentifiedImageError
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from pypdf.generic import ArrayObject, DictionaryObject, IndirectObject

MAX_IMAGE_PIXELS = 30_000_000
MAX_PDF_PAGES = 20

IMAGE_FORMATS: dict[str, tuple[str, str]] = {
    "JPEG": ("jpg", "image/jpeg"),
    "PNG": ("png", "image/png"),
    "WEBP": ("webp", "image/webp"),
}

DANGEROUS_PDF_KEYS = {
    "/JavaScript",
    "/JS",
    "/Launch",
    "/EmbeddedFile",
    "/EmbeddedFiles",
    "/Filespec",
    "/OpenAction",
    "/AA",
    "/RichMedia",
    "/XFA",
    "/AcroForm",
    "/SubmitForm",
    "/ImportData",
    "/GoToR",
    "/URI",
    "/Sound",
    "/Movie",
    "/Screen",
    "/Rendition",
}


class UploadSecurityError(ValueError):
    """Raised when an uploaded file fails validation or sanitization."""


@dataclass(frozen=True)
class SafeImage:
    content: bytes
    extension: str
    content_type: str
    width: int
    height: int


@dataclass(frozen=True)
class SafeDocument:
    content: bytes
    extension: str
    content_type: str


def sanitize_image(
    content: bytes,
    *,
    max_bytes: int,
    max_dimension: int = 2048,
    max_pixels: int = MAX_IMAGE_PIXELS,
    force_format: str | None = None,
    output_quality: int = 88,
) -> SafeImage:
    """Decode, validate, resize, strip metadata, and re-encode an image."""
    if not content:
        raise UploadSecurityError("The uploaded file is empty")
    if len(content) > max_bytes:
        raise UploadSecurityError("The uploaded file exceeds the size limit")

    requested_format = force_format.upper() if force_format else None
    if requested_format is not None and requested_format not in IMAGE_FORMATS:
        raise ValueError("Unsupported image output format")

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            image = Image.open(io.BytesIO(content))
            source_format = (image.format or "").upper()
            if source_format not in IMAGE_FORMATS:
                raise UploadSecurityError("Upload a valid JPEG, PNG, or WebP image")
            if getattr(image, "is_animated", False):
                raise UploadSecurityError("Animated images are not supported")
            width, height = image.size
            if width <= 0 or height <= 0:
                raise UploadSecurityError("Upload a valid image")
            if width * height > max_pixels:
                raise UploadSecurityError("Image dimensions are too large")
            image.load()
            # Honor phone camera orientation before removing EXIF metadata.
            image = ImageOps.exif_transpose(image)
            has_alpha = image.mode in ("RGBA", "LA") or (
                image.mode == "P" and "transparency" in image.info
            )

            if max(image.size) > max_dimension:
                scale = max_dimension / float(max(image.size))
                resized = (max(1, round(image.size[0] * scale)), max(1, round(image.size[1] * scale)))
                image = image.resize(resized, Image.Resampling.LANCZOS)

            target_format = requested_format or source_format
            if target_format == "JPEG":
                if has_alpha:
                    rgba = image.convert("RGBA")
                    background = Image.new("RGB", rgba.size, (255, 255, 255))
                    background.paste(rgba, mask=rgba.getchannel("A"))
                    clean = background
                else:
                    clean = image.convert("RGB")
            else:
                clean = image.convert("RGBA" if has_alpha else "RGB")

            # Rebuild pixel data so EXIF, ICC profiles, comments, and any
            # trailing payload bytes from the original file are discarded.
            clean = Image.frombytes(clean.mode, clean.size, clean.tobytes())
            output = io.BytesIO()
            if target_format == "JPEG":
                clean.save(output, format="JPEG", quality=output_quality, optimize=True)
            elif target_format == "PNG":
                clean.save(output, format="PNG", optimize=True)
            else:
                clean.save(output, format="WEBP", quality=output_quality, method=4)
            result = output.getvalue()
            result_width, result_height = clean.size
    except UploadSecurityError:
        raise
    except (
        UnidentifiedImageError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
        OSError,
        SyntaxError,
        ValueError,
    ) as exc:
        raise UploadSecurityError("Upload a valid JPEG, PNG, or WebP image") from exc

    if not result or len(result) > max_bytes:
        raise UploadSecurityError("The processed image exceeds the size limit")
    extension, content_type = IMAGE_FORMATS[target_format]
    return SafeImage(result, extension, content_type, result_width, result_height)


def _assert_safe_pdf_objects(root: object) -> None:
    stack: list[object] = [root]
    seen: set[object] = set()
    while stack:
        obj = stack.pop()
        if isinstance(obj, IndirectObject):
            marker = ("indirect", obj.idnum, obj.generation)
            if marker in seen:
                continue
            seen.add(marker)
            try:
                stack.append(obj.get_object())
            except Exception as exc:  # pragma: no cover - malformed PDF guard
                raise UploadSecurityError("Upload a valid PDF document") from exc
            continue
        if isinstance(obj, DictionaryObject):
            marker = ("dict", id(obj))
            if marker in seen:
                continue
            seen.add(marker)
            for key, value in obj.items():
                if str(key) in DANGEROUS_PDF_KEYS:
                    raise UploadSecurityError(
                        "PDFs with scripts, embedded files, or active content are not accepted"
                    )
                stack.append(value)
        elif isinstance(obj, ArrayObject):
            marker = ("array", id(obj))
            if marker in seen:
                continue
            seen.add(marker)
            stack.extend(obj)
        elif isinstance(obj, (list, tuple)):
            stack.extend(obj)


def sanitize_pdf(
    content: bytes,
    *,
    max_bytes: int,
    max_pages: int = MAX_PDF_PAGES,
) -> bytes:
    """Validate a PDF and reject active content, scripts, and attachments."""
    if not content:
        raise UploadSecurityError("The uploaded PDF is empty")
    if len(content) > max_bytes:
        raise UploadSecurityError("The uploaded PDF exceeds the size limit")
    if not content.startswith(b"%PDF-"):
        raise UploadSecurityError("Upload a valid PDF document")
    if not content.rstrip().endswith(b"%%EOF"):
        raise UploadSecurityError("Upload a complete, valid PDF document")
    try:
        reader = PdfReader(io.BytesIO(content), strict=False)
        if reader.is_encrypted:
            raise UploadSecurityError("Encrypted PDFs are not accepted")
        pages = reader.pages
        if len(pages) == 0 or len(pages) > max_pages:
            raise UploadSecurityError("PDF has an unsupported number of pages")
        _assert_safe_pdf_objects(reader.trailer)
        for page in pages:
            _assert_safe_pdf_objects(page)
    except UploadSecurityError:
        raise
    except (PdfReadError, KeyError, ValueError, TypeError, AttributeError, IndexError, RecursionError) as exc:
        raise UploadSecurityError("Upload a valid PDF document") from exc
    return content


def sanitize_verification_document(content: bytes, *, max_bytes: int) -> SafeDocument:
    """Validate a KYC upload: safe raster image or a safe PDF."""
    if not content:
        raise UploadSecurityError("Document is empty or exceeds the size limit")
    if len(content) > max_bytes:
        raise UploadSecurityError("Document is empty or exceeds the size limit")
    if content.startswith(b"%PDF-"):
        pdf = sanitize_pdf(content, max_bytes=max_bytes)
        return SafeDocument(pdf, "pdf", "application/pdf")
    image = sanitize_image(
        content,
        max_bytes=max_bytes,
        max_dimension=3000,
        output_quality=90,
    )
    return SafeDocument(image.content, image.extension, image.content_type)
