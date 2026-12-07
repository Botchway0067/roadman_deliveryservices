from __future__ import annotations

import re

PACKAGE_SIZES = ("small", "medium", "large", "extra_large")
UNSPECIFIED = "unspecified"


def normalize_package_size(value: str | None) -> str:
    """Map free-text package descriptions to canonical delivery sizes."""
    if not value:
        return UNSPECIFIED
    text = re.sub(r"[^a-z]+", " ", value.casefold()).strip()
    if not text:
        return UNSPECIFIED
    tokens = set(text.split())
    if "extra large" in text or "xlarge" in text or "xl" in tokens:
        return "extra_large"
    if tokens & {"large", "big"}:
        return "large"
    if tokens & {"medium", "med", "middle"}:
        return "medium"
    if tokens & {"small", "little", "mini"}:
        return "small"
    return UNSPECIFIED
