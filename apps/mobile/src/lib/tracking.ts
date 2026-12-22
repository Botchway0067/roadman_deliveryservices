export type LatLng = { latitude: number; longitude: number };
export type XY = { x: number; y: number };

export const TILE_SIZE = 256;
const EARTH_RADIUS_KM = 6371;

export function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearingDegrees(a: LatLng, b: LatLng): number {
  const lat = ((a.latitude + b.latitude) / 2) * (Math.PI / 180);
  const dx = (b.longitude - a.longitude) * Math.cos(lat);
  const dy = b.latitude - a.latitude;
  if (dx === 0 && dy === 0) return 0;
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

export function projectToWorld(point: LatLng, zoom: number): XY {
  const scale = TILE_SIZE * 2 ** zoom;
  const sin = Math.max(-0.9999, Math.min(0.9999, Math.sin((point.latitude * Math.PI) / 180)));
  return {
    x: ((point.longitude + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

export type MapView = {
  zoom: number;
  center: LatLng;
  centerWorld: XY;
};

export function fitMapView(
  points: LatLng[],
  width: number,
  height: number,
  padding = 46,
  minZoom = 10,
  maxZoom = 16,
): MapView {
  if (points.length === 0) {
    const center = { latitude: 5.6037, longitude: -0.187 };
    return { zoom: 13, center, centerWorld: projectToWorld(center, 13) };
  }
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const point of points) {
    minLat = Math.min(minLat, point.latitude);
    maxLat = Math.max(maxLat, point.latitude);
    minLng = Math.min(minLng, point.longitude);
    maxLng = Math.max(maxLng, point.longitude);
  }
  const center = { latitude: (minLat + maxLat) / 2, longitude: (minLng + maxLng) / 2 };
  let zoom = maxZoom;
  const usableWidth = Math.max(40, width - padding * 2);
  const usableHeight = Math.max(40, height - padding * 2);
  while (zoom > minZoom) {
    const topLeft = projectToWorld({ latitude: maxLat, longitude: minLng }, zoom);
    const bottomRight = projectToWorld({ latitude: minLat, longitude: maxLng }, zoom);
    const spanX = Math.abs(bottomRight.x - topLeft.x);
    const spanY = Math.abs(bottomRight.y - topLeft.y);
    if (spanX <= usableWidth && spanY <= usableHeight) break;
    zoom -= 1;
  }
  return { zoom, center, centerWorld: projectToWorld(center, zoom) };
}

export function toScreen(point: LatLng, view: MapView, width: number, height: number): XY {
  const world = projectToWorld(point, view.zoom);
  return {
    x: world.x - view.centerWorld.x + width / 2,
    y: world.y - view.centerWorld.y + height / 2,
  };
}

export type MapTile = { key: string; url: string; left: number; top: number };

export function tilesForView(view: MapView, width: number, height: number): MapTile[] {
  const count = 2 ** view.zoom;
  const minWorldX = view.centerWorld.x - width / 2;
  const maxWorldX = view.centerWorld.x + width / 2;
  const minWorldY = view.centerWorld.y - height / 2;
  const maxWorldY = view.centerWorld.y + height / 2;
  const startX = Math.floor(minWorldX / TILE_SIZE);
  const endX = Math.floor(maxWorldX / TILE_SIZE);
  const startY = Math.max(0, Math.floor(minWorldY / TILE_SIZE));
  const endY = Math.min(count - 1, Math.floor(maxWorldY / TILE_SIZE));
  const tiles: MapTile[] = [];
  for (let rawX = startX; rawX <= endX; rawX += 1) {
    const wrappedX = ((rawX % count) + count) % count;
    for (let y = startY; y <= endY; y += 1) {
      tiles.push({
        key: `${view.zoom}/${rawX}/${y}`,
        url: `https://tile.openstreetmap.org/${view.zoom}/${wrappedX}/${y}.png`,
        left: rawX * TILE_SIZE - view.centerWorld.x + width / 2,
        top: y * TILE_SIZE - view.centerWorld.y + height / 2,
      });
    }
  }
  return tiles;
}

export type RouteGeometry = {
  points: LatLng[];
  cumulativeKm: number[];
  totalKm: number;
};

export function buildRoute(points: LatLng[]): RouteGeometry {
  const cumulativeKm = [0];
  for (let index = 1; index < points.length; index += 1) {
    cumulativeKm.push(cumulativeKm[index - 1] + haversineKm(points[index - 1], points[index]));
  }
  return { points, cumulativeKm, totalKm: cumulativeKm[cumulativeKm.length - 1] ?? 0 };
}

export type SnappedPosition = {
  point: LatLng;
  bearing: number;
  distanceKm: number;
};

export function snapToRoute(route: RouteGeometry, point: LatLng): SnappedPosition {
  if (route.points.length === 0) {
    return { point, bearing: 0, distanceKm: 0 };
  }
  if (route.points.length === 1) {
    return { point: route.points[0], bearing: 0, distanceKm: 0 };
  }
  const kmPerLat = 110.574;
  const kmPerLng = 111.32 * Math.cos((point.latitude * Math.PI) / 180);
  let bestDistanceSq = Infinity;
  let best: SnappedPosition = {
    point: route.points[0],
    bearing: bearingDegrees(route.points[0], route.points[1]),
    distanceKm: 0,
  };
  for (let index = 0; index < route.points.length - 1; index += 1) {
    const a = route.points[index];
    const b = route.points[index + 1];
    const ax = (a.longitude - point.longitude) * kmPerLng;
    const ay = (a.latitude - point.latitude) * kmPerLat;
    const bx = (b.longitude - point.longitude) * kmPerLng;
    const by = (b.latitude - point.latitude) * kmPerLat;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSq));
    const px = ax + dx * t;
    const py = ay + dy * t;
    const distanceSq = px * px + py * py;
    if (distanceSq < bestDistanceSq) {
      bestDistanceSq = distanceSq;
      const segmentStart = route.cumulativeKm[index];
      const segmentEnd = route.cumulativeKm[index + 1];
      best = {
        point: {
          latitude: a.latitude + (b.latitude - a.latitude) * t,
          longitude: a.longitude + (b.longitude - a.longitude) * t,
        },
        bearing: bearingDegrees(a, b),
        distanceKm: segmentStart + (segmentEnd - segmentStart) * t,
      };
    }
  }
  return best;
}

export function pointAlongRoute(
  route: RouteGeometry,
  distanceKm: number,
): { point: LatLng; bearing: number } {
  if (route.points.length === 0) {
    return { point: { latitude: 0, longitude: 0 }, bearing: 0 };
  }
  if (route.points.length === 1 || route.totalKm === 0) {
    return { point: route.points[0], bearing: 0 };
  }
  const clamped = Math.max(0, Math.min(route.totalKm, distanceKm));
  let low = 0;
  let high = route.cumulativeKm.length - 1;
  while (low < high - 1) {
    const mid = Math.floor((low + high) / 2);
    if (route.cumulativeKm[mid] <= clamped) low = mid;
    else high = mid;
  }
  const start = route.points[low];
  const end = route.points[low + 1] ?? start;
  const segment = route.cumulativeKm[high] - route.cumulativeKm[low];
  const t = segment === 0 ? 0 : (clamped - route.cumulativeKm[low]) / segment;
  return {
    point: {
      latitude: start.latitude + (end.latitude - start.latitude) * t,
      longitude: start.longitude + (end.longitude - start.longitude) * t,
    },
    bearing: bearingDegrees(start, end),
  };
}

const routeCache = new Map<string, LatLng[]>();

// Public OSRM demo server: free road routing with no API key. Callers fall back
// to a straight line when this fails or times out (e.g. offline / slow network).
export async function fetchRoadRoute(start: LatLng, end: LatLng): Promise<LatLng[] | null> {
  const key = [
    start.latitude.toFixed(4),
    start.longitude.toFixed(4),
    end.latitude.toFixed(4),
    end.longitude.toFixed(4),
  ].join(',');
  const cached = routeCache.get(key);
  if (cached) return cached;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const coordinates = `${start.longitude.toFixed(5)},${start.latitude.toFixed(5)};${end.longitude.toFixed(5)},${end.latitude.toFixed(5)}`;
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`,
      { signal: controller.signal, headers: { Accept: 'application/json' } },
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      routes?: { geometry?: { coordinates?: [number, number][] } }[];
    };
    const raw = payload.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(raw) || raw.length < 2) return null;
    const points: LatLng[] = raw.map(([longitude, latitude]) => ({ latitude, longitude }));
    if (routeCache.size > 60) routeCache.clear();
    routeCache.set(key, points);
    return points;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export type TrackingTimelineStep = {
  key: string;
  label: string;
  hint: string;
};

export const TRACKING_STEPS: TrackingTimelineStep[] = [
  { key: 'placed', label: 'Placed', hint: 'Order received' },
  { key: 'confirmed', label: 'Confirmed', hint: 'Vendor accepted' },
  { key: 'preparing', label: 'Preparing', hint: 'Items being packed' },
  { key: 'ready', label: 'Ready', hint: 'Ready for pickup' },
  { key: 'rider_assigned', label: 'Rider assigned', hint: 'Partner heading to vendor' },
  { key: 'picked_up', label: 'Picked up', hint: 'Order collected' },
  { key: 'on_the_way', label: 'On the way', hint: 'Rider heading to you' },
  { key: 'arriving', label: 'Arriving', hint: 'Almost at your door' },
  { key: 'delivered', label: 'Delivered', hint: 'Handed over with PIN' },
];

// "picked_up" is a milestone in the timeline rather than a current stage: once the
// partner picks the order up the live stage becomes "on_the_way" or "arriving".
export function statusToStage(status: string): string {
  switch (status) {
    case 'placed':
    case 'paid':
      return 'placed';
    case 'accepted':
      return 'confirmed';
    case 'preparing':
      return 'preparing';
    case 'ready':
      return 'ready';
    case 'rider_assigned':
      return 'rider_assigned';
    case 'picked_up':
      return 'on_the_way';
    case 'delivered':
    case 'completed':
      return 'delivered';
    case 'cancelled':
      return 'cancelled';
    default:
      return status;
  }
}

export function trackingStepIndex(stage: string): number {
  if (stage === 'picked_up') return TRACKING_STEPS.findIndex((step) => step.key === 'on_the_way');
  const index = TRACKING_STEPS.findIndex((step) => step.key === stage);
  return index === -1 ? 0 : index;
}

export function formatDistanceKm(km: number | null | undefined): string | null {
  if (km == null || Number.isNaN(km)) return null;
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

export function locationAgeLabel(
  seconds: number | null | undefined,
  updatedAt: string | null | undefined,
): string | null {
  let value = seconds ?? null;
  if (value == null && updatedAt) {
    const parsed = new Date(updatedAt).getTime();
    if (!Number.isNaN(parsed)) value = Math.max(0, Math.round((Date.now() - parsed) / 1000));
  }
  if (value == null) return null;
  if (value < 10) return 'just now';
  if (value < 60) return `${value}s ago`;
  const minutes = Math.round(value / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} hr ago`;
}
