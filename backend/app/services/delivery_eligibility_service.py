from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.package_sizes import UNSPECIFIED, normalize_package_size
from app.models.base import utcnow
from app.models.delivery import DeliveryModeConfig, DispatchOffer, DispatchPolicy, PartnerMode
from app.models.enums import DeliveryMode, DispatchOfferStatus, OrderStatus, PartnerModeStatus, UserRole
from app.models.order import Order
from app.models.rider import RiderProfile
from app.models.user import User
from app.services import rider_service
from app.services.delivery_config_service import get_policy


ACTIVE_ORDER_STATUSES = (OrderStatus.RIDER_ASSIGNED, OrderStatus.PICKED_UP)


@dataclass(frozen=True)
class PackageLoad:
    item_count: int
    weight_kg: float | None
    package_sizes: tuple[str, ...]
    is_fragile: bool
    has_unknown_attributes: bool = False


def normalise_building_reference(value: str | None) -> str | None:
    if not value:
        return None
    normalised = re.sub(r"\s+", " ", value.strip()).casefold()
    return normalised or None


def location_age_seconds(profile: RiderProfile, now=None) -> float | None:
    if profile.location_updated_at is None:
        return None
    updated_at = profile.location_updated_at
    if updated_at.tzinfo is None:
        updated_at = updated_at.replace(tzinfo=timezone.utc)
    return max(0.0, ((now or utcnow()) - updated_at).total_seconds())


def mode_limit_reasons(
    *,
    mode_config: DeliveryModeConfig,
    distance_km: float,
    subtotal_pesewas: int,
    load: PackageLoad,
) -> list[str]:
    reasons: list[str] = []
    if distance_km > mode_config.max_distance_km:
        reasons.append(f"Distance exceeds the {mode_config.label} limit of {mode_config.max_distance_km:g} km")
    if subtotal_pesewas > mode_config.max_order_value_pesewas:
        reasons.append(f"Order value exceeds the {mode_config.label} limit")
    if load.item_count > mode_config.max_item_count:
        reasons.append(f"Item count exceeds the {mode_config.label} limit of {mode_config.max_item_count}")
    if load.weight_kg is not None and load.weight_kg > mode_config.max_weight_kg:
        reasons.append(f"Weight exceeds the {mode_config.label} limit of {mode_config.max_weight_kg:g} kg")
    allowed = {normalize_package_size(size) for size in mode_config.allowed_package_sizes}
    unsupported = sorted(
        {size for size in (normalize_package_size(item) for item in load.package_sizes) if size not in allowed and size != UNSPECIFIED}
    )
    if unsupported:
        reasons.append(f"Unsupported package size for {mode_config.label}: {', '.join(unsupported)}")
    return reasons


def partner_mode_reasons(
    *,
    capability: PartnerMode,
    mode_config: DeliveryModeConfig,
    load: PackageLoad,
) -> list[str]:
    reasons: list[str] = []
    if capability.status != PartnerModeStatus.APPROVED:
        reasons.append("This delivery mode is not approved")
    max_weight = min(capability.max_weight_kg, mode_config.max_weight_kg)
    max_items = min(capability.max_item_count, mode_config.max_item_count)
    if load.weight_kg is not None and load.weight_kg > max_weight:
        reasons.append("The load exceeds this partner's weight limit")
    if load.item_count > max_items:
        reasons.append("The load exceeds this partner's item limit")
    allowed = {normalize_package_size(size) for size in capability.allowed_package_sizes}
    unsupported = {
        size for size in (normalize_package_size(item) for item in load.package_sizes) if size not in allowed and size != UNSPECIFIED
    }
    if unsupported:
        reasons.append("The package is outside this partner's approved sizes")
    return reasons


def partner_is_operationally_eligible(
    *,
    profile: RiderProfile,
    user: User,
    capability: PartnerMode,
    mode_config: DeliveryModeConfig,
    policy: DispatchPolicy,
    load: PackageLoad,
    pickup_latitude: float,
    pickup_longitude: float,
    radius_km: float,
    active_job_count: int,
    pending_offer_count: int = 0,
    now=None,
) -> tuple[bool, float, list[str]]:
    now = now or utcnow()
    reasons: list[str] = []
    if not user.is_active or not user.is_verified or user.role != UserRole.RIDER:
        reasons.append("Partner account is not active and verified")
    if not profile.is_verified:
        reasons.append("Partner profile is not verified")
    if not profile.is_available:
        reasons.append("Partner is not available")
    if profile.active_mode != mode_config.mode:
        reasons.append("Partner is working in another mode")
    age = location_age_seconds(profile, now)
    if age is None or age > policy.location_max_age_seconds:
        reasons.append("Partner location is missing or stale")
    if profile.latitude is None or profile.longitude is None:
        reasons.append("Partner location is missing")
        return False, 0.0, reasons
    distance = rider_service.haversine_km(
        from_latitude=profile.latitude,
        from_longitude=profile.longitude,
        to_latitude=pickup_latitude,
        to_longitude=pickup_longitude,
    )
    if distance > min(radius_km, mode_config.max_distance_km):
        reasons.append("Pickup is outside this search zone")
    if active_job_count >= policy.active_job_limit:
        reasons.append("Partner already has an active job")
    if pending_offer_count:
        reasons.append("Partner already has a pending offer")
    reasons.extend(partner_mode_reasons(capability=capability, mode_config=mode_config, load=load))
    return not reasons, distance, reasons


def count_available_partners(
    db: Session,
    *,
    mode_config: DeliveryModeConfig,
    policy: DispatchPolicy,
    pickup_latitude: float,
    pickup_longitude: float,
    load: PackageLoad,
) -> int:
    radius = max((zone.radius_km for zone in mode_config.zones), default=mode_config.max_distance_km)
    radius = min(radius, mode_config.max_distance_km)
    min_latitude, max_latitude, min_longitude, max_longitude = rider_service.coordinate_bounds(
        latitude=pickup_latitude,
        longitude=pickup_longitude,
        radius_km=radius,
    )
    now = utcnow()
    active_jobs = select(
        Order.rider_id.label("rider_id"),
        func.count(Order.id).label("job_count"),
    ).where(Order.status.in_(ACTIVE_ORDER_STATUSES)).group_by(Order.rider_id).subquery()
    pending_offers = select(
        DispatchOffer.rider_id.label("rider_id"),
        func.count(DispatchOffer.id).label("offer_count"),
    ).where(
        DispatchOffer.status == DispatchOfferStatus.PENDING,
        DispatchOffer.expires_at > now,
    ).group_by(DispatchOffer.rider_id).subquery()
    rows = db.execute(
        select(
            RiderProfile,
            User,
            PartnerMode,
            func.coalesce(active_jobs.c.job_count, 0).label("job_count"),
            func.coalesce(pending_offers.c.offer_count, 0).label("offer_count"),
        )
        .join(User, RiderProfile.user_id == User.id)
        .join(PartnerMode, PartnerMode.rider_profile_id == RiderProfile.id)
        .outerjoin(active_jobs, active_jobs.c.rider_id == User.id)
        .outerjoin(pending_offers, pending_offers.c.rider_id == User.id)
        .where(
            RiderProfile.is_available.is_(True),
            RiderProfile.is_verified.is_(True),
            RiderProfile.active_mode == mode_config.mode,
            RiderProfile.latitude.between(min_latitude, max_latitude),
            RiderProfile.longitude.between(min_longitude, max_longitude),
            User.is_active.is_(True),
            User.is_verified.is_(True),
            User.role == UserRole.RIDER,
            PartnerMode.mode == mode_config.mode,
            PartnerMode.status == PartnerModeStatus.APPROVED,
        )
    ).all()
    count = 0
    for profile, user, capability, job_count, offer_count in rows:
        eligible, _, _ = partner_is_operationally_eligible(
            profile=profile,
            user=user,
            capability=capability,
            mode_config=mode_config,
            policy=policy,
            load=load,
            pickup_latitude=pickup_latitude,
            pickup_longitude=pickup_longitude,
            radius_km=radius,
            active_job_count=int(job_count),
            pending_offer_count=int(offer_count),
            now=now,
        )
        count += int(eligible)
    return count
