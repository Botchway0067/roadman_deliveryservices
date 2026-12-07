import re

_DRIVE_ID = r"([A-Za-z0-9_-]{10,})"
_DRIVE_PATTERNS = (
    re.compile(rf"^https?://drive\.google\.com/file/d/{_DRIVE_ID}/"),
    re.compile(rf"^https?://drive\.google\.com/open\?id={_DRIVE_ID}(?:&|$)"),
    re.compile(rf"^https?://drive\.google\.com/uc\?(?:[^#]*&)?id={_DRIVE_ID}(?:&|$)"),
)


def normalize_image_url(value: str | None) -> str | None:
    """Turn Google Drive share links into hotlinkable image URLs."""
    if not value:
        return value
    for pattern in _DRIVE_PATTERNS:
        match = pattern.match(value)
        if match:
            return f"https://lh3.googleusercontent.com/d/{match.group(1)}"
    return value
