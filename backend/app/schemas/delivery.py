from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, Field, model_validator

from app.models.enums import (
    DeliveryMode,
    DeliveryPriority,
    DeliveryQuoteStatus,
    DispatchOfferStatus,
    DispatchStatus,
    PartnerModeStatus,
)
from app.schemas.order import DeliveryLocation, OrderItemIn, StructuredDestination


class DeliveryQuoteCreate(DeliveryLocation, StructuredDestination):
    vendor_id: uuid.UUID
    items: list[OrderItemIn] = Field(min_length=1, max_length=50)
    delivery_address: str = Field(min_length=5, max_length=500)
    delivery_notes: str | None = Field(default=None, max_length=1000)
    priority: DeliveryPriority = DeliveryPriority.STANDARD


class DeliveryOptionOut(BaseModel):
    quote_id: uuid.UUID
    vendor_id: uuid.UUID
    mode: DeliveryMode
    label: str
    description: str
    delivery_fee_pesewas: int
    service_fee_pesewas: int
    partner_compensation_pesewas: int
    estimated_pickup_minutes: int
    estimated_delivery_minutes: int
    distance_km: float
    available_partner_count: int
    available: bool
    recommended: bool
    limitations: list[str]
    pricing_breakdown: dict
    expires_at: datetime


class UnavailableDeliveryOptionOut(BaseModel):
    mode: DeliveryMode
    label: str
    reasons: list[str]


class DeliveryOptionsOut(BaseModel):
    options: list[DeliveryOptionOut]
    unavailable: list[UnavailableDeliveryOptionOut]
    recommendation_reason: str | None = None


class DeliveryQuoteOut(BaseModel):
    id: uuid.UUID
    vendor_id: uuid.UUID
    mode: DeliveryMode
    priority: DeliveryPriority
    status: DeliveryQuoteStatus
    expires_at: datetime
    config_version: int
    policy_version: int
    distance_km: float
    pickup_eta_minutes: int
    delivery_eta_minutes: int
    delivery_fee_pesewas: int
    service_fee_pesewas: int
    partner_compensation_pesewas: int
    platform_delivery_margin_pesewas: int
    subtotal_pesewas: int
    total_pesewas: int
    available_partner_count: int
    limitations: list[str]
    pricing_breakdown: dict

    model_config = {"from_attributes": True}


class PartnerModeInput(BaseModel):
    mode: DeliveryMode
    max_weight_kg: float = Field(gt=0, le=500)
    max_item_count: int = Field(gt=0, le=100)
    allowed_package_sizes: list[str] = Field(min_length=1, max_length=10)
    licence_reference: str | None = Field(default=None, max_length=120)
    insurance_reference: str | None = Field(default=None, max_length=120)
    vehicle_reference: str | None = Field(default=None, max_length=120)


class RiderOnboardingUpdate(BaseModel):
    vehicle_type: str | None = Field(default=None, max_length=40)
    plate_number: str | None = Field(default=None, max_length=40)
    building_reference: str | None = Field(default=None, max_length=80)
    compound_name: str | None = Field(default=None, max_length=160)
    active_mode: DeliveryMode
    modes: list[PartnerModeInput] = Field(min_length=1, max_length=4)

    @model_validator(mode="after")
    def validate_active_mode(self) -> "RiderOnboardingUpdate":
        if self.active_mode not in {mode.mode for mode in self.modes}:
            raise ValueError("Active mode must be included in your selected modes")
        if len({mode.mode for mode in self.modes}) != len(self.modes):
            raise ValueError("Each delivery mode can only be selected once")
        return self


class RiderActiveModeUpdate(BaseModel):
    active_mode: DeliveryMode


class PartnerModeOut(BaseModel):
    id: uuid.UUID
    mode: DeliveryMode
    status: PartnerModeStatus
    max_weight_kg: float
    max_item_count: int
    allowed_package_sizes: list[str]
    licence_reference: str | None = None
    insurance_reference: str | None = None
    vehicle_reference: str | None = None
    review_note: str | None = None
    reviewed_at: datetime | None = None

    model_config = {"from_attributes": True}


class RiderOfferOut(BaseModel):
    id: uuid.UUID
    order_id: uuid.UUID
    mode: DeliveryMode
    status: DispatchOfferStatus
    partner_compensation_pesewas: int
    expires_at: datetime
    pickup_area: str
    destination_area: str
    pickup_distance_km: float
    delivery_distance_km: float
    estimated_pickup_minutes: int
    estimated_delivery_minutes: int
    package_summary: str
    item_count: int
    total_weight_kg: float | None
    is_fragile: bool
    score: float
    explanation: list[str]
    created_at: datetime


class DeliveryPinOut(BaseModel):
    order_id: uuid.UUID
    delivery_pin: str
    expires_at: datetime


class DeliveryPinVerify(BaseModel):
    delivery_pin: str = Field(min_length=6, max_length=6)


class DeliveryTrackingOut(BaseModel):
    order_id: uuid.UUID
    status: str
    # Customer-facing stage derived from the order status and live position:
    # placed, confirmed, preparing, ready, rider_assigned, on_the_way, arriving,
    # delivered or cancelled.
    stage: str
    active_delivery: bool = False
    delivery_mode: DeliveryMode | None
    delivery_priority: DeliveryPriority | None
    dispatch_status: DispatchStatus
    estimated_delivery_minutes: int | None
    eta_minutes: int | None = None
    eta_live: bool = False
    distance_remaining_km: float | None = None
    # "pickup" while the partner is collecting the order, "delivery" after pickup.
    next_stop: str | None = None
    partner_name: str | None = None
    partner_mode: DeliveryMode | None = None
    # Last-known position is shared only during an active delivery, even when stale.
    partner_latitude: float | None = None
    partner_longitude: float | None = None
    partner_location_updated_at: datetime | None = None
    partner_location_age_seconds: int | None = None
    partner_location_fresh: bool = False
    location_max_age_seconds: int = 300
    pickup_latitude: float | None = None
    pickup_longitude: float | None = None
    delivery_latitude: float | None = None
    delivery_longitude: float | None = None
    delivered_at: datetime | None = None


class DispatchZoneInput(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    radius_km: float = Field(gt=0, le=100)
    wave_size: int = Field(gt=0, le=50)
    offer_timeout_seconds: int = Field(gt=10, le=1800)
    sort_order: int = Field(ge=0, le=20)


class DeliveryModeConfigInput(BaseModel):
    mode: DeliveryMode
    label: str = Field(min_length=1, max_length=80)
    description: str = Field(min_length=1, max_length=500)
    is_active: bool = True
    base_fee_pesewas: int = Field(ge=0, le=1_000_000)
    per_km_fee_pesewas: int = Field(ge=0, le=1_000_000)
    minimum_fee_pesewas: int = Field(ge=0, le=1_000_000)
    partner_share_bps: int = Field(ge=0, le=10_000)
    max_distance_km: float = Field(gt=0, le=100)
    max_weight_kg: float = Field(gt=0, le=500)
    max_item_count: int = Field(gt=0, le=100)
    max_order_value_pesewas: int = Field(gt=0, le=100_000_000)
    average_speed_kmh: float = Field(gt=0, le=200)
    pickup_buffer_minutes: int = Field(ge=0, le=120)
    allowed_package_sizes: list[str] = Field(min_length=1, max_length=10)
    zones: list[DispatchZoneInput] = Field(min_length=1, max_length=10)


class DispatchPolicyInput(BaseModel):
    is_enabled: bool
    service_fee_pesewas: int = Field(ge=0, le=100_000)
    location_max_age_seconds: int = Field(ge=30, le=3600)
    location_min_interval_seconds: int = Field(ge=5, le=300)
    active_job_limit: int = Field(ge=1, le=1)
    max_dispatch_seconds: int = Field(ge=60, le=7200)
    quote_ttl_seconds: int = Field(ge=30, le=1800)
    delivery_pin_ttl_seconds: int = Field(ge=300, le=86_400)
    ranking_weights: dict[str, float]
    priority_rules: dict[str, dict[str, float]]
    recommendation_strategy: str = Field(default="eta_then_price", max_length=40)


class DeliveryConfigUpdate(BaseModel):
    policy: DispatchPolicyInput
    modes: list[DeliveryModeConfigInput] = Field(min_length=4, max_length=4)

    @model_validator(mode="after")
    def validate_complete_modes(self) -> "DeliveryConfigUpdate":
        if {mode.mode for mode in self.modes} != set(DeliveryMode):
            raise ValueError("Configuration must include Walk, Cycle, Moto and Drive")
        for mode in self.modes:
            zones = sorted(mode.zones, key=lambda zone: zone.sort_order)
            if len({zone.sort_order for zone in zones}) != len(zones):
                raise ValueError(f"{mode.label} zones must have unique sort order values")
            if any(current.radius_km >= next_zone.radius_km for current, next_zone in zip(zones, zones[1:])):
                raise ValueError(f"{mode.label} zones must have strictly increasing radii")
            if zones[-1].radius_km > mode.max_distance_km:
                raise ValueError(f"{mode.label} search radius cannot exceed its delivery limit")
        return self


class DispatchPolicyOut(BaseModel):
    version: int
    is_enabled: bool
    service_fee_pesewas: int
    location_max_age_seconds: int
    location_min_interval_seconds: int
    active_job_limit: int
    max_dispatch_seconds: int
    quote_ttl_seconds: int
    delivery_pin_ttl_seconds: int
    ranking_weights: dict
    priority_rules: dict
    recommendation_strategy: str

    model_config = {"from_attributes": True}


class DispatchZoneOut(BaseModel):
    id: uuid.UUID
    label: str
    radius_km: float
    wave_size: int
    offer_timeout_seconds: int
    sort_order: int

    model_config = {"from_attributes": True}


class DeliveryModeConfigOut(BaseModel):
    id: uuid.UUID
    mode: DeliveryMode
    label: str
    description: str
    version: int
    is_active: bool
    base_fee_pesewas: int
    per_km_fee_pesewas: int
    minimum_fee_pesewas: int
    partner_share_bps: int
    max_distance_km: float
    max_weight_kg: float
    max_item_count: int
    max_order_value_pesewas: int
    average_speed_kmh: float
    pickup_buffer_minutes: int
    allowed_package_sizes: list[str]
    zones: list[DispatchZoneOut]

    model_config = {"from_attributes": True}


class DeliveryConfigOut(BaseModel):
    policy: DispatchPolicyOut
    modes: list[DeliveryModeConfigOut]


class AdminPartnerModeUpdate(BaseModel):
    status: PartnerModeStatus
    note: str | None = Field(default=None, max_length=255)


class AdminPartnerVerificationUpdate(BaseModel):
    is_verified: bool


class AdminPartnerOut(BaseModel):
    user_id: uuid.UUID
    full_name: str
    email: str
    phone: str | None
    is_active: bool
    is_verified: bool
    phone_verified: bool = False
    email_verified: bool = False
    is_available: bool
    active_mode: DeliveryMode | None
    modes: list[PartnerModeOut]


class DispatchMonitorOrderOut(BaseModel):
    order_id: uuid.UUID
    status: str
    dispatch_status: DispatchStatus
    delivery_mode: DeliveryMode | None
    delivery_priority: DeliveryPriority | None
    dispatch_started_at: datetime | None
    dispatch_expires_at: datetime | None
    active_offer_count: int
    completed_wave_count: int
    rider_name: str | None = None
    pickup_address: str | None = None
    delivery_address: str
