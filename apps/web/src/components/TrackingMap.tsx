"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clock, MapPin, Package, Radio, WifiOff } from "lucide-react";
import { formatDistanceKm, type DeliveryMode, type DeliveryTracking } from "@/lib/delivery";
import {
  bearingDegrees,
  buildRoute,
  fetchRoadRoute,
  fitMapView,
  haversineKm,
  pointAlongRoute,
  snapToRoute,
  tilesForView,
  toScreen,
  type LatLng,
  type MapView,
} from "@/lib/tracking-geo";

type DisplayPosition = { point: LatLng; bearing: number };

function toLatLng(latitude: number | null, longitude: number | null): LatLng | null {
  if (latitude == null || longitude == null) return null;
  return { latitude, longitude };
}

function ageLabel(seconds: number | null, updatedAt: string | null): string | null {
  if (seconds != null) {
    if (seconds < 10) return "just now";
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} min ago`;
    return `${Math.round(minutes / 60)} hr ago`;
  }
  if (!updatedAt) return null;
  const parsed = new Date(updatedAt).getTime();
  if (Number.isNaN(parsed)) return null;
  const diff = Math.max(0, Math.round((Date.now() - parsed) / 1000));
  if (diff < 10) return "just now";
  if (diff < 60) return `${diff}s ago`;
  const minutes = Math.round(diff / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} hr ago`;
}

function polylinePoints(points: LatLng[], view: MapView, width: number, height: number): string {
  return points
    .map((point) => {
      const screen = toScreen(point, view, width, height);
      return `${screen.x.toFixed(1)},${screen.y.toFixed(1)}`;
    })
    .join(" ");
}

function RiderGlyph({ mode = "moto", size = 22 }: { mode?: DeliveryMode | null; size?: number }) {
  if (mode === "drive") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="5.4" y="2.6" width="13.2" height="18.8" rx="4.4" fill="currentColor" />
        <rect x="7.4" y="6.4" width="9.2" height="3.6" rx="1.5" fill="white" fillOpacity="0.9" />
        <rect x="7.8" y="14.4" width="8.4" height="3" rx="1.3" fill="white" fillOpacity="0.55" />
        <circle cx="8.1" cy="4.2" r="1" fill="white" fillOpacity="0.9" />
        <circle cx="15.9" cy="4.2" r="1" fill="white" fillOpacity="0.9" />
      </svg>
    );
  }
  if (mode === "walk") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="4.2" r="2.3" fill="currentColor" />
        <rect x="9.4" y="6.6" width="5.2" height="8.2" rx="2.6" fill="currentColor" />
        <path d="M9 9.2 6.4 12.4M15 9.2l2.6 3.2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        <path d="M10.4 14.2 8 20.4M13.6 14.2 16 20.4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="12" cy="10" r="1.1" fill="white" />
      </svg>
    );
  }
  if (mode === "cycle") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="10.6" y="0.8" width="2.8" height="5.6" rx="1.4" fill="currentColor" />
        <rect x="10.6" y="17.6" width="2.8" height="5.6" rx="1.4" fill="currentColor" />
        <path d="M12 6.4v11.2M8.6 8.4l6.8 7M15.4 8.4l-6.8 7" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.75" />
        <circle cx="12" cy="4.6" r="2" fill="currentColor" />
        <rect x="8.7" y="7.4" width="6.6" height="9.2" rx="3.2" fill="currentColor" />
        <path d="M6 9.4h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="12" cy="12" r="1.5" fill="white" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9.6" y="1.5" width="4.8" height="4.2" rx="2.1" fill="currentColor" />
      <rect x="8.4" y="6" width="7.2" height="12.6" rx="3.3" fill="currentColor" />
      <rect x="9.6" y="18.2" width="4.8" height="4.3" rx="2.1" fill="currentColor" />
      <path d="M5.2 8.1h13.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="11.4" r="1.7" fill="white" />
    </svg>
  );
}

export function TrackingMap({ tracking, className = "" }: { tracking: DeliveryTracking; className?: string }) {
  return <TrackingMapInner key={tracking.order_id} tracking={tracking} className={className} />;
}

function TrackingMapInner({ tracking, className = "" }: { tracking: DeliveryTracking; className?: string }) {
  const pickup = useMemo(
    () => toLatLng(tracking.pickup_latitude, tracking.pickup_longitude),
    [tracking.pickup_latitude, tracking.pickup_longitude],
  );
  const destination = useMemo(
    () => toLatLng(tracking.delivery_latitude, tracking.delivery_longitude),
    [tracking.delivery_latitude, tracking.delivery_longitude],
  );
  const riderTarget = useMemo(
    () =>
      tracking.active_delivery
        ? toLatLng(tracking.partner_latitude, tracking.partner_longitude)
        : null,
    [
      tracking.active_delivery,
      tracking.partner_latitude,
      tracking.partner_longitude,
    ],
  );
  const isPickedUp = tracking.status === "picked_up";

  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [reduceMotion, setReduceMotion] = useState(false);
  const [fullRoute, setFullRoute] = useState<{ key: string; points: LatLng[] } | null>(null);
  const [approachRoute, setApproachRoute] = useState<{ origin: LatLng; points: LatLng[] } | null>(null);
  const approachOriginRef = useRef<LatLng | null>(null);
  const [display, setDisplay] = useState<DisplayPosition | null>(null);
  const displayRef = useRef<DisplayPosition | null>(null);
  const lastTargetRef = useRef("");
  const animationRef = useRef<number | null>(null);

  const updateDisplay = useCallback((next: DisplayPosition | null) => {
    displayRef.current = next;
    setDisplay(next);
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const update = () => {
      const rect = element.getBoundingClientRect();
      setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduceMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const legKey =
    pickup && destination
      ? `${pickup.latitude.toFixed(4)},${pickup.longitude.toFixed(4)}>${destination.latitude.toFixed(4)},${destination.longitude.toFixed(4)}`
      : "";
  const activeFullRoute = fullRoute && fullRoute.key === legKey ? fullRoute.points : null;

  useEffect(() => {
    if (!legKey || !pickup || !destination || !tracking.active_delivery) return;
    if (fullRoute?.key === legKey) return;
    let active = true;
    void fetchRoadRoute(pickup, destination).then((route) => {
      if (active && route) setFullRoute({ key: legKey, points: route });
    });
    return () => {
      active = false;
    };
  }, [legKey, pickup, destination, tracking.active_delivery, fullRoute]);

  useEffect(() => {
    if (tracking.status !== "rider_assigned" || !riderTarget || !pickup) return;
    if (approachRoute && haversineKm(approachRoute.origin, riderTarget) <= 0.25) return;
    if (approachOriginRef.current && haversineKm(approachOriginRef.current, riderTarget) < 0.03) return;
    let active = true;
    const requestedFrom = riderTarget;
    approachOriginRef.current = requestedFrom;
    void fetchRoadRoute(riderTarget, pickup).then((route) => {
      if (!active || !route) return;
      setApproachRoute({ origin: requestedFrom, points: route });
    });
    return () => {
      active = false;
    };
  }, [tracking.status, riderTarget, pickup, approachRoute]);

  const activeApproach =
    tracking.status === "rider_assigned" &&
    approachRoute &&
    riderTarget &&
    haversineKm(approachRoute.origin, riderTarget) <= 0.6
      ? approachRoute.points
      : null;

  const pathPoints = useMemo<LatLng[] | null>(() => {
    if (isPickedUp) {
      if (activeFullRoute) return activeFullRoute;
      if (pickup && destination) return [pickup, destination];
      return null;
    }
    if (tracking.status === "rider_assigned" && activeApproach) return activeApproach;
    return null;
  }, [isPickedUp, activeFullRoute, pickup, destination, tracking.status, activeApproach]);

  const routeGeom = useMemo(
    () => (pathPoints && pathPoints.length >= 2 ? buildRoute(pathPoints) : null),
    [pathPoints],
  );

  useEffect(() => {
    if (animationRef.current !== null) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
    if (!riderTarget) {
      lastTargetRef.current = "";
      return;
    }
    const targetKey = [
      isPickedUp ? "picked" : tracking.status,
      riderTarget.latitude.toFixed(5),
      riderTarget.longitude.toFixed(5),
      routeGeom ? `${routeGeom.points.length}:${routeGeom.totalKm.toFixed(3)}` : "noroute",
    ].join(":");
    const current = displayRef.current;
    if (lastTargetRef.current === targetKey && current) return;
    lastTargetRef.current = targetKey;

    const snappedTarget = routeGeom ? snapToRoute(routeGeom, riderTarget) : null;
    const targetPosition = snappedTarget ? snappedTarget.point : riderTarget;
    const targetBearing = snappedTarget?.bearing ?? (current ? bearingDegrees(current.point, targetPosition) : 0);

    if (!current || reduceMotion) {
      animationRef.current = requestAnimationFrame(() => {
        updateDisplay({ point: targetPosition, bearing: targetBearing });
        animationRef.current = null;
      });
      return () => {
        if (animationRef.current !== null) {
          cancelAnimationFrame(animationRef.current);
          animationRef.current = null;
        }
      };
    }

    const startSnapped = routeGeom ? snapToRoute(routeGeom, current.point) : null;
    const startAlong = startSnapped?.distanceKm ?? 0;
    const endAlong = snappedTarget?.distanceKm ?? 0;
    const travelKm = routeGeom
      ? Math.abs(endAlong - startAlong)
      : haversineKm(current.point, targetPosition);
    const duration = Math.max(900, Math.min(12_000, (travelKm / 0.007) * 1000));
    const startTime = performance.now();
    let lastRender = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      if (now - lastRender >= 30 || progress === 1) {
        lastRender = now;
        if (routeGeom && snappedTarget) {
          const along = startAlong + (endAlong - startAlong) * progress;
          const position = pointAlongRoute(routeGeom, along);
          updateDisplay({ point: position.point, bearing: position.bearing });
        } else {
          updateDisplay({
            point: {
              latitude: current.point.latitude + (targetPosition.latitude - current.point.latitude) * progress,
              longitude: current.point.longitude + (targetPosition.longitude - current.point.longitude) * progress,
            },
            bearing: targetBearing,
          });
        }
      }
      if (progress < 1) {
        animationRef.current = requestAnimationFrame(step);
      } else {
        animationRef.current = null;
      }
    };
    animationRef.current = requestAnimationFrame(step);
    return () => {
      if (animationRef.current !== null) {
        cancelAnimationFrame(animationRef.current);
        animationRef.current = null;
      }
    };
  }, [riderTarget, routeGeom, isPickedUp, tracking.status, reduceMotion, updateDisplay]);

  const plannedRoute = useMemo<LatLng[] | null>(() => {
    if (activeFullRoute) return activeFullRoute;
    if (pickup && destination) return [pickup, destination];
    return null;
  }, [activeFullRoute, pickup, destination]);
  const plannedIsFallback = !activeFullRoute;

  const approachLine = useMemo<LatLng[] | null>(() => {
    if (tracking.status !== "rider_assigned") return null;
    if (activeApproach) return activeApproach;
    if (riderTarget && pickup) return [riderTarget, pickup];
    return null;
  }, [tracking.status, activeApproach, riderTarget, pickup]);

  const viewPoints = useMemo(() => {
    const points: LatLng[] = [];
    if (pickup) points.push(pickup);
    if (destination) points.push(destination);
    if (activeFullRoute) points.push(...activeFullRoute);
    if (riderTarget) points.push(riderTarget);
    return points;
  }, [pickup, destination, activeFullRoute, riderTarget]);

  const view = useMemo(
    () => (size.width > 0 && size.height > 0 ? fitMapView(viewPoints, size.width, size.height) : null),
    [viewPoints, size.width, size.height],
  );

  const tiles = useMemo(
    () => (view && size.width > 0 ? tilesForView(view, size.width, size.height) : []),
    [view, size.width, size.height],
  );

  const pickupScreen = view && pickup && size.width > 0 ? toScreen(pickup, view, size.width, size.height) : null;
  const destinationScreen =
    view && destination && size.width > 0 ? toScreen(destination, view, size.width, size.height) : null;
  const riderDisplay = riderTarget ? (display ?? { point: riderTarget, bearing: 0 }) : null;
  const riderScreen =
    view && riderDisplay && size.width > 0
      ? toScreen(riderDisplay.point, view, size.width, size.height)
      : null;

  const updated = ageLabel(tracking.partner_location_age_seconds, tracking.partner_location_updated_at);
  const hasRiderPosition = Boolean(riderTarget && riderDisplay);
  const isStale = hasRiderPosition && !tracking.partner_location_fresh;
  const riderMode = tracking.partner_mode ?? tracking.delivery_mode ?? "moto";
  const eta = tracking.eta_minutes ?? tracking.estimated_delivery_minutes;
  const distance = formatDistanceKm(tracking.distance_remaining_km);

  if (!pickup && !destination) return null;

  return (
    <div className={className}>
      <div className="roadman-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[color:var(--bg-soft)] text-[color:var(--roadman-green)]">
              <Radio size={17} />
            </span>
            <div>
              <h2 className="text-sm font-extrabold leading-tight">Live delivery map</h2>
              <p className="text-[11px] text-[color:var(--text-muted)]">
                Location is shared only while this delivery is active.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.08em] ${
              !hasRiderPosition
                ? "bg-[color:var(--bg-soft)] text-[color:var(--text-secondary)]"
                : isStale
                  ? "bg-[color:var(--roadman-amber-soft)] text-[color:var(--roadman-amber)]"
                  : "bg-[color:var(--roadman-green-soft)] text-[color:var(--roadman-green)]"
            }`}
          >
            {!hasRiderPosition ? (
              <Clock size={12} />
            ) : isStale ? (
              <WifiOff size={12} />
            ) : (
              <span className="tracking-live-dot h-1.5 w-1.5 rounded-full bg-current" />
            )}
            {!hasRiderPosition
              ? "Waiting for GPS"
              : isStale
                ? `Last known${updated ? ` · ${updated}` : ""}`
                : `Live${updated ? ` · ${updated}` : ""}`}
          </span>
        </div>

        <div ref={containerRef} className="tracking-map relative h-[270px] w-full sm:h-[320px]">
          {view && size.width > 0 && size.height > 0 ? (
            <>
              {tiles.map((tile) => (
                // eslint-disable-next-line @next/next/no-img-element -- Map tiles are remote raster images.
                <img
                  key={tile.key}
                  src={tile.url}
                  alt=""
                  draggable={false}
                  className="tracking-map-tile"
                  style={{ left: tile.left, top: tile.top }}
                />
              ))}
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox={`0 0 ${size.width} ${size.height}`}
                aria-hidden="true"
              >
                {plannedRoute ? (
                  <>
                    <polyline
                      points={polylinePoints(plannedRoute, view, size.width, size.height)}
                      fill="none"
                      stroke="rgba(255,255,255,0.85)"
                      strokeWidth={7}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <polyline
                      points={polylinePoints(plannedRoute, view, size.width, size.height)}
                      fill="none"
                      stroke="var(--roadman-green)"
                      strokeWidth={4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray={plannedIsFallback ? "2 8" : undefined}
                    />
                    {!plannedIsFallback ? (
                      <polyline
                        className="tracking-route-flow"
                        points={polylinePoints(plannedRoute, view, size.width, size.height)}
                        fill="none"
                        stroke="var(--roadman-lime)"
                        strokeWidth={2.4}
                        strokeLinecap="round"
                        strokeDasharray="2 22"
                      />
                    ) : null}
                  </>
                ) : null}
                {approachLine ? (
                  <polyline
                    points={polylinePoints(approachLine, view, size.width, size.height)}
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={activeApproach ? undefined : "7 7"}
                    opacity={0.85}
                  />
                ) : null}
              </svg>

              {pickupScreen ? (
                <div
                  className="pointer-events-none absolute z-10"
                  style={{ left: pickupScreen.x, top: pickupScreen.y, transform: "translate(-50%, -50%)" }}
                  title="Pickup"
                >
                  <span className="grid h-8 w-8 place-items-center rounded-full border-2 border-white bg-[color:var(--roadman-green)] text-white shadow-[0_8px_18px_-8px_rgba(8,76,57,0.7)]">
                    <Package size={15} strokeWidth={2.4} />
                  </span>
                </div>
              ) : null}

              {destinationScreen ? (
                <div
                  className="pointer-events-none absolute z-10"
                  style={{ left: destinationScreen.x, top: destinationScreen.y, transform: "translate(-50%, -50%)" }}
                  title="Drop-off"
                >
                  <span className="grid h-8 w-8 place-items-center rounded-full border-2 border-white bg-[#b86f16] text-white shadow-[0_8px_18px_-8px_rgba(120,70,10,0.7)]">
                    <MapPin size={16} strokeWidth={2.4} />
                  </span>
                </div>
              ) : null}

              {riderScreen && riderDisplay ? (
                <div
                  className={`tracking-rider-marker pointer-events-none absolute z-20 grid h-10 w-10 place-items-center rounded-full border border-[#bfe0cd] bg-white shadow-[0_10px_24px_-10px_rgba(8,76,57,0.65)]${!isStale ? " is-live" : ""}`}
                  data-mode={riderMode}
                  style={{
                    left: riderScreen.x,
                    top: riderScreen.y,
                    transform: "translate(-50%, -50%)",
                    opacity: isStale ? 0.78 : 1,
                  }}
                  title="Delivery partner"
                >
                  {!isStale ? <span className="tracking-rider-halo" aria-hidden="true" /> : null}
                  <span
                    className="tracking-rider-rotor inline-flex text-[#0A4837]"
                    style={{ transform: `rotate(${riderDisplay.bearing}deg)` }}
                  >
                    <span className="tracking-rider-bob inline-flex">
                      <RiderGlyph mode={riderMode} />
                    </span>
                  </span>
                </div>
              ) : null}

              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2.5">
                <span className="pointer-events-auto rounded-lg bg-[color:var(--bg-card)]/90 px-2 py-1 text-[10px] font-semibold text-[color:var(--text-secondary)] shadow-sm backdrop-blur">
                  <a
                    href="https://www.openstreetmap.org/copyright"
                    target="_blank"
                    rel="noreferrer"
                    className="hover:underline"
                  >
                    © OpenStreetMap
                  </a>
                </span>
                {!hasRiderPosition ? (
                  <span className="rounded-lg bg-[color:var(--bg-card)]/90 px-2.5 py-1 text-[11px] font-bold text-[color:var(--text-secondary)] shadow-sm">
                    Waiting for the partner&apos;s first GPS update…
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <div className="grid h-full place-items-center text-xs text-[color:var(--text-muted)]">
              Loading map…
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[color:var(--border-subtle)] px-5 py-3.5 text-xs">
          {eta != null && tracking.active_delivery ? (
            <span className="inline-flex items-center gap-1.5 font-bold text-[color:var(--text-primary)]">
              <Clock size={14} className="text-[color:var(--roadman-green)]" />
              {eta} min{tracking.eta_live ? " (live ETA)" : ""}
            </span>
          ) : null}
          {distance && tracking.active_delivery ? (
            <span className="inline-flex items-center gap-1.5 text-[color:var(--text-secondary)]">
              <MapPin size={14} className="text-[color:var(--roadman-green)]" />
              {distance} remaining
            </span>
          ) : null}
          {isStale ? (
            <span className="basis-full text-[11px] leading-5 text-[color:var(--roadman-amber)]">
              Signal delayed — showing the last known position
              {tracking.partner_location_updated_at
                ? ` from ${new Date(tracking.partner_location_updated_at).toLocaleTimeString("en-GH", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}`
                : ""}
              {updated ? ` (${updated})` : ""}.
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
