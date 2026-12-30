"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Clock3,
  MapPin,
  Navigation,
  PackageCheck,
  Radar,
  Store,
} from "lucide-react";
import { DELIVERY_MODES, type DeliveryMode } from "@/lib/delivery";
import {
  fetchRoadRoute,
  fitMapView,
  tilesForView,
  toScreen,
  type LatLng,
  type MapView,
} from "@/lib/tracking-geo";
import { formatPesewas, statusLabel } from "@/lib/workspace";

export type RadarOffer = {
  id: string;
  order_id: string;
  mode: DeliveryMode;
  status: string;
  partner_compensation_pesewas: number;
  expires_at: string;
  pickup_area: string;
  destination_area: string;
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  delivery_latitude?: number | null;
  delivery_longitude?: number | null;
  pickup_distance_km: number;
  delivery_distance_km: number;
  estimated_pickup_minutes: number;
  estimated_delivery_minutes: number;
  package_summary: string;
  item_count: number;
  total_weight_kg: number | null;
  is_fragile: boolean;
  created_at?: string;
};

export type RadarActiveJob = {
  id: string;
  vendor_name: string;
  status: string;
  delivery_latitude: number | null;
  delivery_longitude: number | null;
};

type OfferCoords = { pickup: LatLng | null; destination: LatLng | null };

function parseCoords(value: string): LatLng | null {
  const match = value.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!match) return null;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return { latitude, longitude };
}

function toLatLng(latitude: number | null | undefined, longitude: number | null | undefined): LatLng | null {
  if (latitude == null || longitude == null) return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude };
}

function offerCoords(offer: RadarOffer): OfferCoords {
  const pickup =
    toLatLng(offer.pickup_latitude, offer.pickup_longitude) ?? parseCoords(offer.pickup_area);
  const destination =
    toLatLng(offer.delivery_latitude, offer.delivery_longitude) ?? parseCoords(offer.destination_area);
  return { pickup, destination };
}

function polylinePoints(points: LatLng[], view: MapView, width: number, height: number): string {
  return points
    .map((point) => {
      const screen = toScreen(point, view, width, height);
      return `${screen.x.toFixed(1)},${screen.y.toFixed(1)}`;
    })
    .join(" ");
}

function motionPath(points: LatLng[], view: MapView, width: number, height: number): string {
  return points
    .map((point, index) => {
      const screen = toScreen(point, view, width, height);
      return `${index === 0 ? "M" : "L"} ${screen.x.toFixed(1)} ${screen.y.toFixed(1)}`;
    })
    .join(" ");
}

function countdown(expiresAt: string, now: number): string {
  if (!now) return "Calculating…";
  const seconds = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000));
  if (seconds <= 0) return "Expired";
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function offerLegMinutes(offer: RadarOffer): number {
  return Math.max(1, offer.estimated_delivery_minutes - offer.estimated_pickup_minutes);
}

export function RiderJobMap({
  offers,
  selectedOfferId,
  onSelect,
  riderLocation,
  activeJob,
  now,
}: {
  offers: RadarOffer[];
  selectedOfferId: string | null;
  onSelect: (offerId: string) => void;
  riderLocation: LatLng | null;
  activeJob?: RadarActiveJob | null;
  now: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [reduceMotion, setReduceMotion] = useState(false);
  const [selectedRoute, setSelectedRoute] = useState<{ key: string; points: LatLng[] } | null>(null);
  const knownIdsRef = useRef<Set<string> | null>(null);
  const [freshIds, setFreshIds] = useState<Set<string>>(new Set());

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

  const offerIdsKey = offers.map((offer) => offer.id).join("|");

  useEffect(() => {
    const ids = offerIdsKey ? offerIdsKey.split("|") : [];
    const previous = knownIdsRef.current;
    knownIdsRef.current = new Set(ids);
    if (!previous) return;
    const added = ids.filter((id) => !previous.has(id));
    if (added.length === 0) return;
    setFreshIds((current) => new Set([...current, ...added]));
    const timer = window.setTimeout(() => {
      setFreshIds((current) => {
        const next = new Set(current);
        added.forEach((id) => next.delete(id));
        return next;
      });
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [offerIdsKey]);

  const selectedOffer = offers.find((offer) => offer.id === selectedOfferId) ?? offers[0] ?? null;
  const selectedCoords = useMemo(
    () => (selectedOffer ? offerCoords(selectedOffer) : { pickup: null, destination: null }),
    [selectedOffer],
  );
  const selectedKey =
    selectedOffer && selectedCoords.pickup && selectedCoords.destination
      ? `${selectedOffer.id}:${selectedCoords.pickup.latitude.toFixed(3)},${selectedCoords.pickup.longitude.toFixed(3)}>${selectedCoords.destination.latitude.toFixed(3)},${selectedCoords.destination.longitude.toFixed(3)}`
      : "";

  useEffect(() => {
    if (!selectedKey || !selectedCoords.pickup || !selectedCoords.destination) return;
    let active = true;
    void fetchRoadRoute(selectedCoords.pickup, selectedCoords.destination).then((route) => {
      if (active && route) setSelectedRoute({ key: selectedKey, points: route });
    });
    return () => {
      active = false;
    };
  }, [selectedKey, selectedCoords]);

  const activeDropoff = activeJob
    ? toLatLng(activeJob.delivery_latitude, activeJob.delivery_longitude)
    : null;

  const offerEntries = useMemo(
    () => offers.map((offer) => ({ offer, coords: offerCoords(offer) })),
    [offers],
  );

  const viewPoints = useMemo(() => {
    const points: LatLng[] = [];
    for (const entry of offerEntries) {
      if (entry.coords.pickup) points.push(entry.coords.pickup);
      if (entry.coords.destination) points.push(entry.coords.destination);
    }
    if (riderLocation) points.push(riderLocation);
    if (activeDropoff) points.push(activeDropoff);
    if (selectedRoute?.key === selectedKey) points.push(...selectedRoute.points);
    return points;
  }, [offerEntries, riderLocation, activeDropoff, selectedRoute, selectedKey]);

  const view = useMemo(
    () => (size.width > 0 && size.height > 0 ? fitMapView(viewPoints, size.width, size.height, 66, 11, 15) : null),
    [viewPoints, size.width, size.height],
  );
  const tiles = useMemo(
    () => (view && size.width > 0 ? tilesForView(view, size.width, size.height) : []),
    [view, size.width, size.height],
  );

  const selectedRoutePoints = useMemo<LatLng[]>(() => {
    if (!selectedOffer || !selectedCoords.pickup || !selectedCoords.destination) return [];
    if (selectedRoute?.key === selectedKey && selectedRoute.points.length >= 2) {
      return selectedRoute.points;
    }
    return [selectedCoords.pickup, selectedCoords.destination];
  }, [selectedOffer, selectedCoords, selectedRoute, selectedKey]);

  const selectedPath =
    view && selectedRoutePoints.length >= 2 && size.width > 0
      ? motionPath(selectedRoutePoints, view, size.width, size.height)
      : "";
  const selectedFlow = useMemo(
    () => (view && selectedRoutePoints.length >= 2 ? polylinePoints(selectedRoutePoints, view, size.width, size.height) : ""),
    [view, selectedRoutePoints, size.width, size.height],
  );
  const parcelDuration = Math.max(4.5, Math.min(11, 4 + offers.length));

  const riderScreen =
    view && riderLocation && size.width > 0 ? toScreen(riderLocation, view, size.width, size.height) : null;
  const activeDropoffScreen =
    view && activeDropoff && size.width > 0 ? toScreen(activeDropoff, view, size.width, size.height) : null;

  return (
    <section className="rider-radar" aria-labelledby="rider-radar-heading">
      <header className="rider-radar-head">
        <div className="rider-radar-title">
          <span className="rider-radar-icon" aria-hidden="true"><Radar size={20} /></span>
          <div>
            <h2 id="rider-radar-heading">Job radar</h2>
            <p>Approximate vendor → customer route for each targeted job. New orders animate in as they arrive.</p>
          </div>
        </div>
        <span className={`rider-radar-pill${offers.length > 0 ? " is-live" : ""}`}>
          {offers.length > 0 ? (
            <>
              <span className="tracking-live-dot" aria-hidden="true" />
              {offers.length} open job{offers.length === 1 ? "" : "s"}
            </>
          ) : (
            <>
              <Radar size={12} aria-hidden="true" />
              Scanning
            </>
          )}
        </span>
      </header>

      <div className="rider-radar-body">
        <div ref={containerRef} className="rider-radar-map tracking-map">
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

              <span className="rider-radar-shade" aria-hidden="true" />
              {!reduceMotion ? <span className="rider-radar-sweep" aria-hidden="true" /> : null}

              <svg
                className="pointer-events-none absolute inset-0 h-full w-full"
                viewBox={`0 0 ${size.width} ${size.height}`}
                aria-hidden="true"
              >
                {offerEntries.map(({ offer, coords }) => {
                  if (!coords.pickup || !coords.destination) return null;
                  const selected = selectedOffer?.id === offer.id;
                  const points = polylinePoints([coords.pickup, coords.destination], view, size.width, size.height);
                  if (selected) return null;
                  return (
                    <g key={offer.id} opacity={0.65}>
                      <polyline
                        points={points}
                        fill="none"
                        stroke="rgba(255,255,255,0.8)"
                        strokeWidth={5.5}
                        strokeLinecap="round"
                      />
                      <polyline
                        points={points}
                        fill="none"
                        stroke="var(--roadman-green)"
                        strokeWidth={2.6}
                        strokeLinecap="round"
                        strokeDasharray="5 7"
                      />
                    </g>
                  );
                })}

                {selectedFlow ? (
                  <>
                    <polyline
                      points={selectedFlow}
                      fill="none"
                      stroke="rgba(255,255,255,0.92)"
                      strokeWidth={8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <polyline
                      points={selectedFlow}
                      fill="none"
                      stroke="var(--roadman-green)"
                      strokeWidth={4.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {!reduceMotion ? (
                      <polyline
                        className="tracking-route-flow"
                        points={selectedFlow}
                        fill="none"
                        stroke="var(--roadman-lime)"
                        strokeWidth={2.4}
                        strokeLinecap="round"
                        strokeDasharray="2 22"
                      />
                    ) : null}
                    {selectedPath && !reduceMotion ? (
                      <g className="rider-radar-parcel">
                        <circle r={11} fill="var(--roadman-lime)" opacity={0.32} />
                        <circle r={6.5} fill="var(--roadman-lime)" stroke="#ffffff" strokeWidth={2} />
                        <circle r={2} fill="var(--roadman-green-deep)" />
                        <animateMotion
                          dur={`${parcelDuration}s`}
                          repeatCount="indefinite"
                          path={selectedPath}
                          rotate="auto"
                        />
                      </g>
                    ) : null}
                  </>
                ) : null}
              </svg>

              {offerEntries.map(({ offer, coords }, index) => {
                if (!coords.pickup || !coords.destination) return null;
                const selected = selectedOffer?.id === offer.id;
                const fresh = freshIds.has(offer.id);
                const pickupScreen = toScreen(coords.pickup, view, size.width, size.height);
                const destinationScreen = toScreen(coords.destination, view, size.width, size.height);
                return (
                  <div key={offer.id}>
                    <button
                      type="button"
                      className={`rider-radar-marker vendor${selected ? " is-selected" : ""}${fresh ? " is-fresh" : ""}`}
                      style={{ left: pickupScreen.x, top: pickupScreen.y }}
                      onClick={() => onSelect(offer.id)}
                      title={`Vendor pickup · job ${index + 1}`}
                      aria-label={`Select job ${index + 1}: vendor pickup`}
                    >
                      <span className="rider-radar-marker-ping" aria-hidden="true" />
                      <Store size={15} strokeWidth={2.4} aria-hidden="true" />
                      <span className="rider-radar-marker-index">{index + 1}</span>
                      {selected ? <span className="rider-radar-tag">Vendor</span> : null}
                      {fresh ? <span className="rider-radar-new">New</span> : null}
                    </button>
                    <button
                      type="button"
                      className={`rider-radar-marker customer${selected ? " is-selected" : ""}${fresh ? " is-fresh" : ""}`}
                      style={{ left: destinationScreen.x, top: destinationScreen.y }}
                      onClick={() => onSelect(offer.id)}
                      title={`Customer drop-off · job ${index + 1}`}
                      aria-label={`Select job ${index + 1}: customer drop-off`}
                    >
                      <span className="rider-radar-marker-ping" aria-hidden="true" />
                      <MapPin size={16} strokeWidth={2.4} aria-hidden="true" />
                      <span className="rider-radar-marker-index">{index + 1}</span>
                      {selected ? <span className="rider-radar-tag">Customer</span> : null}
                    </button>
                  </div>
                );
              })}

              {riderScreen ? (
                <div
                  className="rider-radar-you"
                  style={{ left: riderScreen.x, top: riderScreen.y }}
                  title="Your last shared location"
                >
                  <span className="rider-radar-you-ring" aria-hidden="true" />
                  <span className="rider-radar-you-dot" aria-hidden="true">
                    <Navigation size={13} strokeWidth={2.6} />
                  </span>
                  <span className="rider-radar-tag is-you">You</span>
                </div>
              ) : null}

              {activeDropoffScreen && activeJob ? (
                <div
                  className="rider-radar-marker active-dropoff"
                  style={{ left: activeDropoffScreen.x, top: activeDropoffScreen.y }}
                  title={`Active delivery drop-off · ${statusLabel(activeJob.status)}`}
                >
                  <span className="rider-radar-marker-ping" aria-hidden="true" />
                  <PackageCheck size={16} strokeWidth={2.4} aria-hidden="true" />
                  <span className="rider-radar-tag">Drop-off</span>
                </div>
              ) : null}

              {offers.length === 0 ? (
                <div className="rider-radar-scan-card" role="status">
                  <span className="rider-radar-scan-icon" aria-hidden="true"><Radar size={22} /></span>
                  <strong>Scanning for nearby orders…</strong>
                  <span>New jobs animate onto the map the moment RoadMan offers one to you.</span>
                </div>
              ) : null}

              <div className="rider-radar-legend">
                <span><i className="vendor" /> Vendor</span>
                <span><i className="customer" /> Customer</span>
                {riderLocation ? <span><i className="you" /> You</span> : null}
              </div>

              <a
                className="rider-radar-attribution"
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
              >
                © OpenStreetMap
              </a>
            </>
          ) : (
            <div className="grid h-full place-items-center text-xs text-[color:var(--text-muted)]">Loading map…</div>
          )}
        </div>

        <aside className="rider-radar-side" aria-label="Job radar details">
          {selectedOffer ? (
            <>
              <div className="rider-radar-selected">
                <span className="rider-radar-eyebrow">Selected job</span>
                <h3>{selectedOffer.package_summary}</h3>
                <p className="rider-radar-order">
                  {DELIVERY_MODES[selectedOffer.mode].label} · #{selectedOffer.order_id.slice(0, 8).toUpperCase()}
                </p>

                <ol className="rider-radar-stops">
                  <li>
                    <span className="rider-radar-stop-dot vendor"><Store size={13} strokeWidth={2.4} /></span>
                    <div>
                      <strong>Vendor pickup</strong>
                      <small>
                        {selectedOffer.pickup_distance_km.toFixed(1)} km from you · ~{selectedOffer.estimated_pickup_minutes} min
                      </small>
                    </div>
                  </li>
                  <li>
                    <span className="rider-radar-stop-dot customer"><MapPin size={14} strokeWidth={2.4} /></span>
                    <div>
                      <strong>Customer drop-off</strong>
                      <small>
                        {selectedOffer.delivery_distance_km.toFixed(1)} km leg · ~{offerLegMinutes(selectedOffer)} min
                      </small>
                    </div>
                  </li>
                </ol>

                <dl className="rider-radar-metrics">
                  <div><dt>Pickup ETA</dt><dd>{selectedOffer.estimated_pickup_minutes} min</dd></div>
                  <div><dt>To customer</dt><dd>{offerLegMinutes(selectedOffer)} min</dd></div>
                  <div><dt>Total trip</dt><dd>{selectedOffer.estimated_delivery_minutes} min</dd></div>
                </dl>

                <div className="rider-radar-pay">
                  <span>Your compensation</span>
                  <strong>{formatPesewas(selectedOffer.partner_compensation_pesewas)}</strong>
                </div>

                <div className="rider-radar-tags">
                  <span>{selectedOffer.item_count} item{selectedOffer.item_count === 1 ? "" : "s"}</span>
                  {selectedOffer.total_weight_kg !== null ? <span>{selectedOffer.total_weight_kg} kg</span> : null}
                  {selectedOffer.is_fragile ? <span className="fragile">Fragile</span> : null}
                </div>

                <span className={`rider-radar-timer${(new Date(selectedOffer.expires_at).getTime() - now) <= 0 ? " expired" : ""}`}>
                  <Clock3 size={13} aria-hidden="true" />
                  Respond within {countdown(selectedOffer.expires_at, now)}
                </span>
              </div>

              {offers.length > 1 ? (
                <div className="rider-radar-jobs" role="group" aria-label="Jobs shown on the map">
                  {offers.map((offer, index) => {
                    const selected = offer.id === selectedOffer.id;
                    const fresh = freshIds.has(offer.id);
                    return (
                      <button
                        key={offer.id}
                        type="button"
                        className={`rider-radar-job${selected ? " is-selected" : ""}`}
                        aria-pressed={selected}
                        onClick={() => onSelect(offer.id)}
                      >
                        <span className="rider-radar-job-index">{index + 1}</span>
                        <span className="rider-radar-job-copy">
                          <strong>{offer.package_summary}</strong>
                          <small>
                            {offer.pickup_distance_km.toFixed(1)} km to vendor · ~{offer.estimated_delivery_minutes} min total
                          </small>
                        </span>
                        {fresh ? <span className="rider-radar-new">New</span> : null}
                        <span className="rider-radar-job-pay">{formatPesewas(offer.partner_compensation_pesewas)}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </>
          ) : (
            <div className="rider-radar-empty">
              <span className="rider-radar-empty-icon" aria-hidden="true"><Radar size={22} /></span>
              <strong>No jobs on the radar yet</strong>
              <p>
                Go online with a fresh location. When RoadMan dispatches an order near you, its vendor → customer
                route appears here with pickup and drop-off times.
              </p>
              <ul>
                <li>Green marker = vendor pickup</li>
                <li>Coral marker = customer drop-off</li>
                <li>Route animates with the live ETA split</li>
              </ul>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
