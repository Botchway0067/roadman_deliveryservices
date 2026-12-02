from __future__ import annotations

import math
from datetime import timezone

from app.core.config import settings
from app.models.base import utcnow
from app.models.order import Order
from app.models.rider import RiderProfile

EARTH_RADIUS_KM = 6371.0


def haversine_km(
    *,
    from_latitude: float,
    from_longitude: float,
    to_latitude: float,
    to_longitude: float,
) -> float:
    latitude_delta = math.radians(to_latitude - from_latitude)
    longitude_delta = math.radians(to_longitude - from_longitude)
    from_latitude_radians = math.radians(from_latitude)
    to_latitude_radians = math.radians(to_latitude)
    value = (
        math.sin(latitude_delta / 2) ** 2
        + math.cos(from_latitude_radians)
        * math.cos(to_latitude_radians)
        * math.sin(longitude_delta / 2) ** 2
    )
    return EARTH_RADIUS_KM * 2 * math.asin(math.sqrt(min(1.0, value)))


def coordinate_bounds(
    *, latitude: float, longitude: float, radius_km: float
) -> tuple[float, float, float, float]:
    latitude_delta = math.degrees(radius_km / EARTH_RADIUS_KM)
    longitude_delta = math.degrees(
        radius_km / (EARTH_RADIUS_KM * max(math.cos(math.radians(latitude)), 0.01))
    )
    return (
        max(-90.0, latitude - latitude_delta),
        min(90.0, latitude + latitude_delta),
        max(-180.0, longitude - longitude_delta),
        min(180.0, longitude + longitude_delta),
    )


def location_is_fresh(profile: RiderProfile) -> bool:
    if (
        profile.latitude is None
        or profile.longitude is None
        or profile.location_updated_at is None
    ):
        return False
    updated_at = profile.location_updated_at
    if updated_at.tzinfo is None:
        updated_at = updated_at.replace(tzinfo=timezone.utc)
    age_seconds = (utcnow() - updated_at).total_seconds()
    return age_seconds <= settings.RIDER_LOCATION_MAX_AGE_MINUTES * 60


def distance_to_order(profile: RiderProfile, order: Order) -> float | None:
    if (
        profile.latitude is None
        or profile.longitude is None
        or order.delivery_latitude is None
        or order.delivery_longitude is None
    ):
        return None
    return haversine_km(
        from_latitude=profile.latitude,
        from_longitude=profile.longitude,
        to_latitude=order.delivery_latitude,
        to_longitude=order.delivery_longitude,
    )


def order_is_nearby(profile: RiderProfile, order: Order) -> bool:
    distance = distance_to_order(profile, order)
    return distance is not None and distance <= settings.RIDER_SEARCH_RADIUS_KM
