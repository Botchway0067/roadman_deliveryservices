from __future__ import annotations

import math

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.delivery import DeliveryModeConfig, DispatchPolicy, DispatchZone
from app.models.enums import DeliveryMode, DeliveryPriority
from app.schemas.delivery import DeliveryConfigUpdate


DEFAULT_MODES: dict[DeliveryMode, dict] = {
    DeliveryMode.WALK: {
        "label": "Roadman Walk",
        "description": "Low-impact delivery for nearby essentials and light packages.",
        "base_fee_pesewas": 600, "per_km_fee_pesewas": 180, "minimum_fee_pesewas": 1000,
        "partner_share_bps": 8200, "max_distance_km": 3.0, "max_weight_kg": 10.0,
        "max_item_count": 8, "max_order_value_pesewas": 150_000, "average_speed_kmh": 4.5,
        "pickup_buffer_minutes": 1, "allowed_package_sizes": ["small", "medium"],
        "zones": [(0.75, 3, 45), (2.0, 5, 60), (3.0, 6, 90)],
    },
    DeliveryMode.CYCLE: {
        "label": "Roadman Cycle",
        "description": "Efficient neighbourhood delivery with no fuel emissions.",
        "base_fee_pesewas": 800, "per_km_fee_pesewas": 160, "minimum_fee_pesewas": 1200,
        "partner_share_bps": 8000, "max_distance_km": 7.0, "max_weight_kg": 20.0,
        "max_item_count": 12, "max_order_value_pesewas": 300_000, "average_speed_kmh": 14.0,
        "pickup_buffer_minutes": 1, "allowed_package_sizes": ["small", "medium", "large"],
        "zones": [(1.5, 3, 45), (4.0, 5, 60), (7.0, 7, 90)],
    },
    DeliveryMode.MOTO: {
        "label": "Roadman Moto",
        "description": "Fast city delivery for everyday parcels and moderate loads.",
        "base_fee_pesewas": 1000, "per_km_fee_pesewas": 140, "minimum_fee_pesewas": 1500,
        "partner_share_bps": 7800, "max_distance_km": 12.0, "max_weight_kg": 25.0,
        "max_item_count": 20, "max_order_value_pesewas": 600_000, "average_speed_kmh": 22.0,
        "pickup_buffer_minutes": 2, "allowed_package_sizes": ["small", "medium", "large"],
        "zones": [(2.0, 4, 35), (6.0, 6, 45), (12.0, 8, 60)],
    },
    DeliveryMode.DRIVE: {
        "label": "Roadman Drive",
        "description": "Comfortable transport for bulky, fragile, and higher-value orders.",
        "base_fee_pesewas": 1800, "per_km_fee_pesewas": 220, "minimum_fee_pesewas": 2500,
        "partner_share_bps": 7500, "max_distance_km": 20.0, "max_weight_kg": 150.0,
        "max_item_count": 50, "max_order_value_pesewas": 2_000_000, "average_speed_kmh": 28.0,
        "pickup_buffer_minutes": 4, "allowed_package_sizes": ["small", "medium", "large", "extra_large"],
        "zones": [(3.0, 4, 40), (10.0, 6, 55), (20.0, 8, 75)],
    },
}

DEFAULT_RANKING_WEIGHTS = {
    "proximity": 0.4,
    "same_building": 0.25,
    "response_rate": 0.15,
    "acceptance_rate": 0.1,
    "location_freshness": 0.1,
}

DEFAULT_PRIORITY_RULES = {
    "ECONOMY": {"fee_multiplier": 0.9, "eta_extra_minutes": 15, "dispatch_timeout_multiplier": 1.25},
    "STANDARD": {"fee_multiplier": 1.0, "eta_extra_minutes": 0, "dispatch_timeout_multiplier": 1.0},
    "EXPRESS": {"fee_multiplier": 1.25, "eta_extra_minutes": -10, "dispatch_timeout_multiplier": 0.8},
    "IMMEDIATE": {"fee_multiplier": 1.5, "eta_extra_minutes": -20, "dispatch_timeout_multiplier": 0.65},
}


class DeliveryConfigError(ValueError):
    pass


def ensure_delivery_configuration(db: Session) -> None:
    policy = db.scalar(select(DispatchPolicy).order_by(DispatchPolicy.version.desc()).limit(1))
    modes = list(db.scalars(select(DeliveryModeConfig)).all())
    created = policy is None or len(modes) < len(DeliveryMode)
    if policy is None:
        db.add(DispatchPolicy(
            ranking_weights=dict(DEFAULT_RANKING_WEIGHTS),
            priority_rules={key: dict(value) for key, value in DEFAULT_PRIORITY_RULES.items()},
        ))
        db.flush()
    existing_modes = {mode.mode for mode in modes}
    for mode, values in DEFAULT_MODES.items():
        if mode in existing_modes:
            continue
        config = DeliveryModeConfig(mode=mode, **{key: value for key, value in values.items() if key != "zones"})
        db.add(config)
        db.flush()
        for index, (radius, wave_size, timeout) in enumerate(values["zones"]):
            db.add(DispatchZone(
                mode_config_id=config.id,
                label=f"Zone {index + 1} · {radius:g} km",
                radius_km=radius,
                wave_size=wave_size,
                offer_timeout_seconds=timeout,
                sort_order=index,
            ))
    if created:
        db.commit()


def get_policy(db: Session, *, lock: bool = False) -> DispatchPolicy:
    ensure_delivery_configuration(db)
    stmt = select(DispatchPolicy).order_by(DispatchPolicy.version.desc()).limit(1)
    if lock:
        stmt = stmt.with_for_update()
    policy = db.scalar(stmt)
    if policy is None:
        raise DeliveryConfigError("Dispatch policy is not configured")
    return policy


def get_mode(db: Session, mode: DeliveryMode, *, lock: bool = False) -> DeliveryModeConfig:
    ensure_delivery_configuration(db)
    stmt = select(DeliveryModeConfig).where(DeliveryModeConfig.mode == mode).options(selectinload(DeliveryModeConfig.zones))
    if lock:
        stmt = stmt.with_for_update()
    config = db.scalar(stmt)
    if config is None:
        raise DeliveryConfigError(f"{mode.value} delivery is not configured")
    return config


def get_modes(db: Session) -> list[DeliveryModeConfig]:
    ensure_delivery_configuration(db)
    return list(db.scalars(
        select(DeliveryModeConfig)
        .options(selectinload(DeliveryModeConfig.zones))
        .order_by(DeliveryModeConfig.mode)
    ).all())


def _validate_policy_values(payload: DeliveryConfigUpdate) -> None:
    if payload.policy.recommendation_strategy not in {"eta_then_price", "price_then_eta", "balanced"}:
        raise DeliveryConfigError("Unsupported recommendation strategy")
    weights = payload.policy.ranking_weights
    if set(weights) != set(DEFAULT_RANKING_WEIGHTS) or any(not math.isfinite(value) or value < 0 for value in weights.values()):
        raise DeliveryConfigError("Ranking weights must include all supported factors and cannot be negative")
    if sum(weights.values()) <= 0:
        raise DeliveryConfigError("At least one ranking weight must be positive")
    if set(payload.policy.priority_rules) != {priority.name for priority in DeliveryPriority}:
        raise DeliveryConfigError("Priority rules must include Economy, Standard, Express and Immediate")
    for rules in payload.policy.priority_rules.values():
        if set(rules) != {"fee_multiplier", "eta_extra_minutes", "dispatch_timeout_multiplier"}:
            raise DeliveryConfigError("Each priority rule must define fee, ETA and dispatch timeout factors")
        if any(not math.isfinite(value) for value in rules.values()):
            raise DeliveryConfigError("Priority rule values must be finite")
        if rules["fee_multiplier"] < 0 or rules["dispatch_timeout_multiplier"] <= 0:
            raise DeliveryConfigError("Priority multipliers must be positive")


def update_configuration(db: Session, payload: DeliveryConfigUpdate, *, commit: bool = True) -> tuple[DispatchPolicy, list[DeliveryModeConfig]]:
    _validate_policy_values(payload)
    policy = get_policy(db, lock=True)
    policy.version += 1
    policy.is_enabled = payload.policy.is_enabled
    policy.service_fee_pesewas = payload.policy.service_fee_pesewas
    policy.location_max_age_seconds = payload.policy.location_max_age_seconds
    policy.location_min_interval_seconds = payload.policy.location_min_interval_seconds
    policy.active_job_limit = payload.policy.active_job_limit
    policy.max_dispatch_seconds = payload.policy.max_dispatch_seconds
    policy.quote_ttl_seconds = payload.policy.quote_ttl_seconds
    policy.delivery_pin_ttl_seconds = payload.policy.delivery_pin_ttl_seconds
    policy.ranking_weights = payload.policy.ranking_weights
    policy.priority_rules = payload.policy.priority_rules
    policy.recommendation_strategy = payload.policy.recommendation_strategy

    updated_modes: list[DeliveryModeConfig] = []
    for mode_payload in payload.modes:
        config = get_mode(db, mode_payload.mode, lock=True)
        config.version += 1
        for field in (
            "label", "description", "is_active", "base_fee_pesewas", "per_km_fee_pesewas",
            "minimum_fee_pesewas", "partner_share_bps", "max_distance_km", "max_weight_kg",
            "max_item_count", "max_order_value_pesewas", "average_speed_kmh",
            "pickup_buffer_minutes", "allowed_package_sizes",
        ):
            setattr(config, field, getattr(mode_payload, field))
        config.zones.clear()
        db.flush()
        for zone in mode_payload.zones:
            db.add(DispatchZone(mode_config_id=config.id, **zone.model_dump()))
        updated_modes.append(config)
    if commit:
        db.commit()
        db.refresh(policy)
        for config in updated_modes:
            db.refresh(config)
    else:
        db.flush()
    return policy, updated_modes
