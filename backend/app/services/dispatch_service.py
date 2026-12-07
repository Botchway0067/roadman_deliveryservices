from __future__ import annotations

import math
import logging
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import and_, case, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.package_sizes import UNSPECIFIED, normalize_package_size
from app.models.base import utcnow
from app.models.delivery import DeliveryQuote, DispatchOffer, DispatchWave, PartnerMode
from app.models.enums import (
    DeliveryMode,
    DispatchOfferStatus,
    DispatchStatus,
    DispatchWaveStatus,
    OrderStatus,
    PartnerModeStatus,
    UserRole,
)
from app.models.order import Order, OrderStatusHistory
from app.models.rider import RiderProfile
from app.models.user import User
from app.schemas.delivery import RiderOfferOut
from app.services import delivery_eligibility_service, notifications, rider_service
from app.services.delivery_eligibility_service import ACTIVE_ORDER_STATUSES, PackageLoad


logger = logging.getLogger("roadman.dispatch")


class DispatchError(ValueError):
    pass


class DispatchConflict(DispatchError):
    pass


def _aware(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def _load_for_order(db: Session, order: Order) -> PackageLoad:
    if order.quote_id:
        quote = db.get(DeliveryQuote, order.quote_id)
        if quote:
            items = quote.request_snapshot["items"]
            known_weights = all(item["weight_kg"] is not None for item in items)
            return PackageLoad(
                item_count=sum(item["quantity"] for item in items),
                weight_kg=sum(item["weight_kg"] * item["quantity"] for item in items) if known_weights else None,
                package_sizes=tuple(sorted({normalize_package_size(item["package_size"]) for item in items})),
                is_fragile=any(item["is_fragile"] for item in items),
                has_unknown_attributes=not known_weights
                or any(normalize_package_size(item["package_size"]) == UNSPECIFIED for item in items),
            )
    return PackageLoad(
        item_count=sum(item.quantity for item in order.items),
        weight_kg=order.total_weight_kg,
        package_sizes=tuple(sorted({normalize_package_size(size) for size in (order.package_sizes or [UNSPECIFIED])})),
        is_fragile=order.is_fragile,
        has_unknown_attributes=order.total_weight_kg is None or not order.package_sizes,
    )


def _operational_snapshot(db: Session, order: Order) -> tuple[dict, dict]:
    if not order.quote_id:
        raise DispatchError("This legacy order does not have a delivery-mode quote")
    quote = db.get(DeliveryQuote, order.quote_id)
    if not quote:
        raise DispatchError("Delivery quote is missing")
    snapshot = quote.request_snapshot
    return snapshot["mode_config"], snapshot["dispatch_policy"]


def _priority_rule(order: Order, policy_snapshot: dict) -> dict:
    if not order.delivery_priority:
        return policy_snapshot["priority_rules"]["STANDARD"]
    return policy_snapshot["priority_rules"].get(order.delivery_priority.name, policy_snapshot["priority_rules"]["STANDARD"])


def _candidate_rows(
    db: Session,
    *,
    mode: DeliveryMode,
    pickup_latitude: float,
    pickup_longitude: float,
    radius_km: float,
):
    min_latitude, max_latitude, min_longitude, max_longitude = rider_service.coordinate_bounds(
        latitude=pickup_latitude,
        longitude=pickup_longitude,
        radius_km=radius_km,
    )
    active_jobs = select(
        Order.rider_id.label("rider_id"),
        func.count(Order.id).label("job_count"),
    ).where(Order.status.in_(ACTIVE_ORDER_STATUSES)).group_by(Order.rider_id).subquery()
    pending_offers = select(
        DispatchOffer.rider_id.label("rider_id"),
        func.count(DispatchOffer.id).label("offer_count"),
    ).where(
        DispatchOffer.status == DispatchOfferStatus.PENDING,
        DispatchOffer.expires_at > utcnow(),
    ).group_by(DispatchOffer.rider_id).subquery()
    offer_history = select(
        DispatchOffer.rider_id.label("rider_id"),
        func.count(DispatchOffer.id).label("offer_count"),
        func.sum(case((DispatchOffer.status.in_((DispatchOfferStatus.ACCEPTED, DispatchOfferStatus.DECLINED)), 1), else_=0)).label("response_count"),
        func.sum(case((DispatchOffer.status == DispatchOfferStatus.ACCEPTED, 1), else_=0)).label("accept_count"),
    ).group_by(DispatchOffer.rider_id).subquery()
    return list(db.execute(
        select(
            RiderProfile,
            User,
            PartnerMode,
            func.coalesce(active_jobs.c.job_count, 0).label("job_count"),
            func.coalesce(pending_offers.c.offer_count, 0).label("pending_count"),
            func.coalesce(offer_history.c.offer_count, 0).label("history_offers"),
            func.coalesce(offer_history.c.response_count, 0).label("history_responses"),
            func.coalesce(offer_history.c.accept_count, 0).label("history_accepts"),
        )
        .join(User, RiderProfile.user_id == User.id)
        .join(PartnerMode, PartnerMode.rider_profile_id == RiderProfile.id)
        .outerjoin(active_jobs, active_jobs.c.rider_id == User.id)
        .outerjoin(pending_offers, pending_offers.c.rider_id == User.id)
        .outerjoin(offer_history, offer_history.c.rider_id == User.id)
        .where(
            RiderProfile.is_available.is_(True),
            RiderProfile.is_verified.is_(True),
            RiderProfile.active_mode == mode,
            RiderProfile.latitude.between(min_latitude, max_latitude),
            RiderProfile.longitude.between(min_longitude, max_longitude),
            User.is_active.is_(True),
            User.is_verified.is_(True),
            User.role == UserRole.RIDER,
            PartnerMode.mode == mode,
            PartnerMode.status == PartnerModeStatus.APPROVED,
        )
    ).all())


def _rank_candidates(
    db: Session,
    *,
    order: Order,
    mode_snapshot: dict,
    policy_snapshot: dict,
    load: PackageLoad,
    radius_km: float,
    excluded_rider_ids: set[uuid.UUID],
) -> list[dict]:
    policy = type("PolicySnapshot", (), policy_snapshot)()
    mode_config = type("ModeSnapshot", (), mode_snapshot)()
    now = utcnow()
    candidates: list[dict] = []
    weights = policy_snapshot["ranking_weights"]
    weight_total = sum(weights.values()) or 1.0
    pickup_building = delivery_eligibility_service.normalise_building_reference(order.pickup_building_reference)
    for profile, user, capability, job_count, pending_count, history_offers, history_responses, history_accepts in _candidate_rows(
        db,
        mode=order.delivery_mode,
        pickup_latitude=order.pickup_latitude,
        pickup_longitude=order.pickup_longitude,
        radius_km=radius_km,
    ):
        if user.id in excluded_rider_ids:
            continue
        eligible, distance, _ = delivery_eligibility_service.partner_is_operationally_eligible(
            profile=profile,
            user=user,
            capability=capability,
            mode_config=mode_config,
            policy=policy,
            load=load,
            pickup_latitude=order.pickup_latitude,
            pickup_longitude=order.pickup_longitude,
            radius_km=radius_km,
            active_job_count=int(job_count),
            pending_offer_count=int(pending_count),
            now=now,
        )
        if not eligible:
            continue
        age = delivery_eligibility_service.location_age_seconds(profile, now) or 0
        same_building = bool(
            pickup_building
            and pickup_building == delivery_eligibility_service.normalise_building_reference(profile.building_reference)
        )
        response_rate = int(history_responses) / int(history_offers) if history_offers else 0.5
        acceptance_rate = int(history_accepts) / int(history_responses) if history_responses else 0.5
        factors = {
            "proximity": max(0.0, 1.0 - distance / radius_km),
            "same_building": 1.0 if same_building else 0.0,
            "response_rate": response_rate,
            "acceptance_rate": acceptance_rate,
            "location_freshness": max(0.0, 1.0 - age / policy_snapshot["location_max_age_seconds"]),
            "pickup_distance_km": round(distance, 3),
        }
        score = sum(float(factors[key]) * float(value) for key, value in weights.items()) / weight_total
        explanation = [f"{distance:.2f} km from pickup"]
        if same_building:
            explanation.append("Same confirmed building reference")
        explanation.append(f"Location updated {int(age)} seconds ago")
        if history_offers:
            explanation.append(f"Historical response rate {response_rate:.0%}")
        candidates.append({
            "rider_id": user.id,
            "score": score,
            "factors": factors,
            "explanation": explanation,
            "distance": distance,
        })
    return sorted(candidates, key=lambda candidate: (-candidate["score"], candidate["distance"], str(candidate["rider_id"])))


def _finish_wave(wave: DispatchWave, status: DispatchWaveStatus, now: datetime) -> None:
    wave.status = status
    wave.completed_at = now


def _open_next_wave(db: Session, order: Order, now: datetime) -> DispatchWave | None:
    mode_snapshot, policy_snapshot = _operational_snapshot(db, order)
    zones = sorted(mode_snapshot["zones"], key=lambda zone: zone["sort_order"])
    existing_waves = list(db.scalars(
        select(DispatchWave).where(DispatchWave.order_id == order.id).order_by(DispatchWave.zone_index)
    ).all())
    active_wave = next((wave for wave in existing_waves if wave.status == DispatchWaveStatus.ACTIVE), None)
    if active_wave:
        return active_wave
    deadline = _aware(order.dispatch_expires_at) if order.dispatch_expires_at else now
    if now >= deadline or not zones:
        order.dispatch_status = DispatchStatus.EXPIRED
        return None
    next_index = max((wave.zone_index for wave in existing_waves), default=-1) + 1
    if next_index >= len(zones):
        order.dispatch_status = DispatchStatus.EXPIRED
        return None
    zone = zones[next_index]
    load = _load_for_order(db, order)
    excluded = set(db.scalars(select(DispatchOffer.rider_id).where(DispatchOffer.order_id == order.id)).all())
    candidates = _rank_candidates(
        db,
        order=order,
        mode_snapshot=mode_snapshot,
        policy_snapshot=policy_snapshot,
        load=load,
        radius_km=min(zone["radius_km"], mode_snapshot["max_distance_km"]),
        excluded_rider_ids=excluded,
    )
    wave = DispatchWave(
        order_id=order.id,
        mode=order.delivery_mode,
        zone_index=next_index,
        radius_km=zone["radius_km"],
        status=DispatchWaveStatus.ACTIVE if candidates else DispatchWaveStatus.COMPLETED,
        candidate_count=len(candidates),
        started_at=now,
        expires_at=min(deadline, now + timedelta(seconds=zone["offer_timeout_seconds"])),
        completed_at=now if not candidates else None,
        ranking_snapshot=[
            {
                "rider_id": str(candidate["rider_id"]),
                "score": round(candidate["score"], 6),
                "factors": candidate["factors"],
                "explanation": candidate["explanation"],
            }
            for candidate in candidates[:zone["wave_size"]]
        ],
    )
    db.add(wave)
    db.flush()
    if not candidates:
        return _open_next_wave(db, order, now)
    timeout_multiplier = float(_priority_rule(order, policy_snapshot).get("dispatch_timeout_multiplier", 1))
    offer_timeout = min(
        zone["offer_timeout_seconds"],
        max(1, int(zone["offer_timeout_seconds"] * timeout_multiplier)),
        max(1, int((deadline - now).total_seconds())),
    )
    wave.expires_at = min(deadline, now + timedelta(seconds=offer_timeout))
    for candidate in candidates[:zone["wave_size"]]:
        db.add(DispatchOffer(
            order_id=order.id,
            wave_id=wave.id,
            rider_id=candidate["rider_id"],
            mode=order.delivery_mode,
            status=DispatchOfferStatus.PENDING,
            partner_compensation_pesewas=order.partner_compensation_pesewas or 0,
            expires_at=min(deadline, now + timedelta(seconds=offer_timeout)),
            score=candidate["score"],
            factors=candidate["factors"],
            explanation=candidate["explanation"],
        ))
    order.dispatch_status = DispatchStatus.OFFERED
    db.flush()
    return wave


def start_dispatch(db: Session, *, order_id: uuid.UUID, commit: bool = True) -> Order:
    order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if not order:
        raise DispatchError("Order not found")
    if order.rider_id or order.status != OrderStatus.READY:
        raise DispatchError("Only an unassigned ready order can be dispatched")
    if order.dispatch_status != DispatchStatus.NOT_STARTED:
        return order
    mode_snapshot, policy_snapshot = _operational_snapshot(db, order)
    if not policy_snapshot["is_enabled"] or order.pickup_latitude is None or order.pickup_longitude is None:
        order.dispatch_status = DispatchStatus.EXPIRED
        if commit:
            db.commit()
        return order
    now = utcnow()
    timeout_multiplier = float(_priority_rule(order, policy_snapshot).get("dispatch_timeout_multiplier", 1))
    order.dispatch_status = DispatchStatus.SEARCHING
    order.dispatch_started_at = now
    order.dispatch_expires_at = now + timedelta(seconds=int(policy_snapshot["max_dispatch_seconds"] * timeout_multiplier))
    _open_next_wave(db, order, now)
    if commit:
        db.commit()
        db.refresh(order)
    else:
        db.flush()
    return order


def _complete_due_wave(db: Session, *, wave_id: uuid.UUID, now: datetime) -> None:
    wave = db.get(DispatchWave, wave_id)
    if not wave or wave.status != DispatchWaveStatus.ACTIVE:
        return
    order = db.scalar(select(Order).where(Order.id == wave.order_id).with_for_update())
    if not order or order.rider_id:
        _finish_wave(wave, DispatchWaveStatus.CANCELLED, now)
        db.commit()
        return
    pending = list(db.scalars(select(DispatchOffer).where(
        DispatchOffer.wave_id == wave.id,
        DispatchOffer.status == DispatchOfferStatus.PENDING,
    )).all())
    expired = [offer for offer in pending if _aware(offer.expires_at) <= now]
    for offer in expired:
        offer.status = DispatchOfferStatus.EXPIRED
        offer.responded_at = now
    remaining = [offer for offer in pending if offer not in expired]
    if remaining and _aware(wave.expires_at) > now:
        db.commit()
        return
    for offer in remaining:
        offer.status = DispatchOfferStatus.EXPIRED
        offer.responded_at = now
    _finish_wave(wave, DispatchWaveStatus.COMPLETED, now)
    _open_next_wave(db, order, now)
    db.commit()


def process_due_dispatches(db: Session) -> int:
    processed = 0
    now = utcnow()
    ready_ids = list(db.scalars(
        select(Order.id)
        .where(
            Order.status == OrderStatus.READY,
            Order.rider_id.is_(None),
            Order.quote_id.is_not(None),
            Order.dispatch_status == DispatchStatus.NOT_STARTED,
        )
        .order_by(Order.created_at, Order.id)
        .limit(50)
    ).all())
    for order_id in ready_ids:
        try:
            start_dispatch(db, order_id=order_id)
            processed += 1
        except Exception:
            db.rollback()
            logger.exception("Failed to start dispatch for order %s", order_id)
    due_wave_ids = list(db.scalars(
        select(DispatchWave.id)
        .where(DispatchWave.status == DispatchWaveStatus.ACTIVE)
        .order_by(DispatchWave.expires_at)
        .limit(50)
    ).all())
    for wave_id in due_wave_ids:
        wave = db.get(DispatchWave, wave_id)
        if not wave:
            continue
        pending_count = db.scalar(select(func.count(DispatchOffer.id)).where(
            DispatchOffer.wave_id == wave_id,
            DispatchOffer.status == DispatchOfferStatus.PENDING,
        )) or 0
        if _aware(wave.expires_at) <= now or pending_count == 0:
            try:
                _complete_due_wave(db, wave_id=wave_id, now=utcnow())
                processed += 1
            except Exception:
                db.rollback()
                logger.exception("Failed to complete dispatch wave %s", wave_id)
    expired_ids = list(db.scalars(select(Order.id).where(
        Order.rider_id.is_(None),
        Order.status == OrderStatus.READY,
        Order.dispatch_status.in_((DispatchStatus.SEARCHING, DispatchStatus.OFFERED)),
        Order.dispatch_expires_at.is_not(None),
        Order.dispatch_expires_at <= now,
    )).all())
    for order_id in expired_ids:
        order = db.scalar(select(Order).where(Order.id == order_id).with_for_update())
        if order:
            pending_offers = db.scalars(select(DispatchOffer).where(
                DispatchOffer.order_id == order.id,
                DispatchOffer.status == DispatchOfferStatus.PENDING,
            )).all()
            for offer in pending_offers:
                offer.status = DispatchOfferStatus.EXPIRED
                offer.responded_at = now
            active_waves = db.scalars(select(DispatchWave).where(
                DispatchWave.order_id == order.id,
                DispatchWave.status == DispatchWaveStatus.ACTIVE,
            )).all()
            for wave in active_waves:
                _finish_wave(wave, DispatchWaveStatus.COMPLETED, now)
            order.dispatch_status = DispatchStatus.EXPIRED
            db.commit()
            processed += 1
    return processed


def accept_offer(db: Session, *, rider_id: uuid.UUID, offer_id: uuid.UUID) -> Order:
    offer = db.scalar(select(DispatchOffer).where(
        DispatchOffer.id == offer_id,
        DispatchOffer.rider_id == rider_id,
    ))
    if not offer:
        raise DispatchError("Offer not found")
    order = db.scalar(select(Order).where(Order.id == offer.order_id).with_for_update())
    if not order:
        raise DispatchError("Order not found")
    profile = db.scalar(select(RiderProfile).where(RiderProfile.user_id == rider_id).with_for_update())
    user = db.get(User, rider_id)
    offer = db.scalar(select(DispatchOffer).where(DispatchOffer.id == offer_id).with_for_update())
    now = utcnow()
    if not offer or offer.status != DispatchOfferStatus.PENDING or _aware(offer.expires_at) <= now:
        raise DispatchConflict("This offer is no longer available")
    if order.rider_id or order.status != OrderStatus.READY or order.dispatch_status != DispatchStatus.OFFERED:
        raise DispatchConflict("This order has already been assigned or is not ready")
    if order.dispatch_expires_at and _aware(order.dispatch_expires_at) <= now:
        raise DispatchConflict("The dispatch window has expired")
    mode_snapshot, policy_snapshot = _operational_snapshot(db, order)
    capability = db.scalar(select(PartnerMode).where(
        PartnerMode.rider_profile_id == profile.id if profile else None,
        PartnerMode.mode == order.delivery_mode,
    ))
    wave = db.get(DispatchWave, offer.wave_id) if offer else None
    if not profile or not user or not capability or not wave:
        raise DispatchConflict("Your partner profile is incomplete")
    active_jobs = db.scalar(select(func.count(Order.id)).where(
        Order.rider_id == rider_id,
        Order.status.in_(ACTIVE_ORDER_STATUSES),
    )) or 0
    other_pending = db.scalar(select(func.count(DispatchOffer.id)).where(
        DispatchOffer.rider_id == rider_id,
        DispatchOffer.id != offer.id,
        DispatchOffer.status == DispatchOfferStatus.PENDING,
        DispatchOffer.expires_at > now,
    )) or 0
    mode_config = type("ModeSnapshot", (), mode_snapshot)()
    policy = type("PolicySnapshot", (), policy_snapshot)()
    eligible, _, reasons = delivery_eligibility_service.partner_is_operationally_eligible(
        profile=profile,
        user=user,
        capability=capability,
        mode_config=mode_config,
        policy=policy,
        load=_load_for_order(db, order),
        pickup_latitude=order.pickup_latitude,
        pickup_longitude=order.pickup_longitude,
        radius_km=wave.radius_km,
        active_job_count=int(active_jobs),
        pending_offer_count=int(other_pending),
        now=now,
    )
    if not eligible:
        raise DispatchConflict("; ".join(reasons))
    try:
        result = db.execute(update(Order).where(
            Order.id == order.id,
            Order.rider_id.is_(None),
            Order.status == OrderStatus.READY,
            Order.dispatch_status == DispatchStatus.OFFERED,
        ).values(
            rider_id=rider_id,
            status=OrderStatus.RIDER_ASSIGNED,
            dispatch_status=DispatchStatus.ASSIGNED,
            assigned_at=now,
        ).execution_options(synchronize_session=False))
        if result.rowcount != 1:
            raise DispatchConflict("This order was assigned to another partner")
        order.rider_id = rider_id
        order.status = OrderStatus.RIDER_ASSIGNED
        order.dispatch_status = DispatchStatus.ASSIGNED
        order.assigned_at = now
        offer.status = DispatchOfferStatus.ACCEPTED
        offer.responded_at = now
        other_offers = db.scalars(select(DispatchOffer).where(
            DispatchOffer.order_id == order.id,
            DispatchOffer.id != offer.id,
            DispatchOffer.status == DispatchOfferStatus.PENDING,
        )).all()
        for other in other_offers:
            other.status = DispatchOfferStatus.WITHDRAWN
            other.responded_at = now
        waves = db.scalars(select(DispatchWave).where(
            DispatchWave.order_id == order.id,
            DispatchWave.status == DispatchWaveStatus.ACTIVE,
        )).all()
        for wave in waves:
            _finish_wave(wave, DispatchWaveStatus.COMPLETED, now)
        profile.is_available = False
        db.add(OrderStatusHistory(
            order_id=order.id,
            status=OrderStatus.RIDER_ASSIGNED,
            note="Partner accepted dispatch offer",
            actor_id=rider_id,
        ))
        db.commit()
        db.refresh(order)
        notifications.notify_order_event_async(order.id, "rider_assigned")
        return order
    except IntegrityError as exc:
        db.rollback()
        raise DispatchConflict("You already have an active delivery") from exc
    except Exception:
        db.rollback()
        raise


def decline_offer(db: Session, *, rider_id: uuid.UUID, offer_id: uuid.UUID) -> None:
    offer = db.scalar(select(DispatchOffer).where(
        DispatchOffer.id == offer_id,
        DispatchOffer.rider_id == rider_id,
    ))
    if not offer:
        raise DispatchError("Offer not found")
    order = db.scalar(select(Order).where(Order.id == offer.order_id).with_for_update())
    if not order:
        raise DispatchError("Order not found")
    offer = db.scalar(select(DispatchOffer).where(DispatchOffer.id == offer_id).with_for_update())
    now = utcnow()
    if not offer or offer.status != DispatchOfferStatus.PENDING:
        raise DispatchConflict("This offer has already been handled")
    offer.status = DispatchOfferStatus.DECLINED
    offer.responded_at = now
    pending_count = db.scalar(select(func.count(DispatchOffer.id)).where(
        DispatchOffer.wave_id == offer.wave_id,
        DispatchOffer.status == DispatchOfferStatus.PENDING,
    )) or 0
    if pending_count == 0:
        wave = db.get(DispatchWave, offer.wave_id)
        if wave:
            _finish_wave(wave, DispatchWaveStatus.COMPLETED, now)
        _open_next_wave(db, order, now)
    db.commit()


def list_rider_offers(db: Session, *, rider_id: uuid.UUID) -> list[RiderOfferOut]:
    now = utcnow()
    offers = list(db.scalars(select(DispatchOffer).where(
        DispatchOffer.rider_id == rider_id,
        DispatchOffer.status == DispatchOfferStatus.PENDING,
        DispatchOffer.expires_at > now,
    ).order_by(DispatchOffer.expires_at, DispatchOffer.id)).all())
    output: list[RiderOfferOut] = []
    for offer in offers:
        order = db.scalar(select(Order).where(Order.id == offer.order_id).options(selectinload(Order.items)))
        if not order:
            continue
        mode_snapshot, _ = _operational_snapshot(db, order)
        distance = float(offer.factors.get("pickup_distance_km", 0))
        pickup_eta = mode_snapshot["pickup_buffer_minutes"] + math.ceil(distance / mode_snapshot["average_speed_kmh"] * 60)
        package_summary = f"{sum(item.quantity for item in order.items)} items · {', '.join(order.package_sizes)}"
        if order.is_fragile:
            package_summary += " · fragile"
        output.append(RiderOfferOut(
            id=offer.id,
            order_id=order.id,
            mode=offer.mode,
            status=offer.status,
            partner_compensation_pesewas=offer.partner_compensation_pesewas,
            expires_at=offer.expires_at,
            pickup_area=f"{order.pickup_latitude:.2f}, {order.pickup_longitude:.2f}",
            destination_area=f"{order.delivery_latitude:.2f}, {order.delivery_longitude:.2f}",
            pickup_distance_km=distance,
            delivery_distance_km=round(rider_service.haversine_km(
                from_latitude=order.pickup_latitude,
                from_longitude=order.pickup_longitude,
                to_latitude=order.delivery_latitude,
                to_longitude=order.delivery_longitude,
            ), 3),
            estimated_pickup_minutes=pickup_eta,
            estimated_delivery_minutes=(order.estimated_delivery_minutes or 0) + pickup_eta,
            package_summary=package_summary,
            item_count=sum(item.quantity for item in order.items),
            total_weight_kg=order.total_weight_kg,
            is_fragile=order.is_fragile,
            score=round(offer.score, 4),
            explanation=offer.explanation,
            created_at=offer.created_at,
        ))
    return output


def cancel_dispatch(db: Session, *, order: Order, now: datetime | None = None) -> None:
    now = now or utcnow()
    offers = db.scalars(select(DispatchOffer).where(
        DispatchOffer.order_id == order.id,
        DispatchOffer.status == DispatchOfferStatus.PENDING,
    )).all()
    for offer in offers:
        offer.status = DispatchOfferStatus.CANCELLED
        offer.responded_at = now
    waves = db.scalars(select(DispatchWave).where(
        DispatchWave.order_id == order.id,
        DispatchWave.status == DispatchWaveStatus.ACTIVE,
    )).all()
    for wave in waves:
        _finish_wave(wave, DispatchWaveStatus.CANCELLED, now)
    if not order.rider_id:
        order.dispatch_status = DispatchStatus.CANCELLED
