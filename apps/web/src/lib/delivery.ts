export type DeliveryMode = "walk" | "cycle" | "moto" | "drive";
export type DeliveryPriority = "economy" | "standard" | "express" | "immediate";
export type DispatchStatus = "not_started" | "searching" | "offered" | "assigned" | "expired" | "cancelled";

export type DeliveryOption = {
  quote_id: string;
  vendor_id: string;
  mode: DeliveryMode;
  label: string;
  description: string;
  delivery_fee_pesewas: number;
  service_fee_pesewas: number;
  partner_compensation_pesewas: number;
  estimated_pickup_minutes: number;
  estimated_delivery_minutes: number;
  distance_km: number;
  available_partner_count: number;
  available: boolean;
  recommended: boolean;
  limitations: string[];
  pricing_breakdown: Record<string, number | string>;
  expires_at: string;
};

export type DeliveryOptions = {
  options: DeliveryOption[];
  unavailable: { mode: DeliveryMode; label: string; reasons: string[] }[];
  recommendation_reason: string | null;
};

export type DeliveryQuote = {
  id: string;
  vendor_id: string;
  mode: DeliveryMode;
  priority: DeliveryPriority;
  status: "active" | "consumed" | "expired";
  expires_at: string;
  config_version: number;
  policy_version: number;
  distance_km: number;
  pickup_eta_minutes: number;
  delivery_eta_minutes: number;
  delivery_fee_pesewas: number;
  service_fee_pesewas: number;
  partner_compensation_pesewas: number;
  platform_delivery_margin_pesewas: number;
  subtotal_pesewas: number;
  total_pesewas: number;
  available_partner_count: number;
  limitations: string[];
  pricing_breakdown: Record<string, number | string>;
};

export type DeliveryPinOut = {
  order_id: string;
  delivery_pin: string;
  expires_at: string;
};

export type DeliveryTrackingStage =
  | "placed"
  | "confirmed"
  | "preparing"
  | "ready"
  | "rider_assigned"
  | "on_the_way"
  | "arriving"
  | "delivered"
  | "cancelled";

export type DeliveryTracking = {
  order_id: string;
  status: string;
  stage: DeliveryTrackingStage | string;
  active_delivery: boolean;
  delivery_mode: DeliveryMode | null;
  delivery_priority: DeliveryPriority | null;
  dispatch_status: DispatchStatus;
  estimated_delivery_minutes: number | null;
  eta_minutes: number | null;
  eta_live: boolean;
  distance_remaining_km: number | null;
  next_stop: "pickup" | "delivery" | null;
  partner_name: string | null;
  partner_mode: DeliveryMode | null;
  partner_latitude: number | null;
  partner_longitude: number | null;
  partner_location_updated_at: string | null;
  partner_location_age_seconds: number | null;
  partner_location_fresh: boolean;
  location_max_age_seconds: number;
  pickup_latitude: number | null;
  pickup_longitude: number | null;
  delivery_latitude: number | null;
  delivery_longitude: number | null;
  delivered_at: string | null;
};

export type TrackingTimelineStep = {
  key: string;
  label: string;
  hint: string;
};

export const TRACKING_STEPS: TrackingTimelineStep[] = [
  { key: "placed", label: "Placed", hint: "Order received" },
  { key: "confirmed", label: "Confirmed", hint: "Vendor accepted" },
  { key: "preparing", label: "Preparing", hint: "Items being packed" },
  { key: "ready", label: "Ready", hint: "Ready for pickup" },
  { key: "rider_assigned", label: "Rider assigned", hint: "Partner heading to vendor" },
  { key: "picked_up", label: "Picked up", hint: "Order collected" },
  { key: "on_the_way", label: "On the way", hint: "Rider heading to you" },
  { key: "arriving", label: "Arriving", hint: "Almost at your door" },
  { key: "delivered", label: "Delivered", hint: "Handed over with PIN" },
];

// "picked_up" is a milestone in the timeline rather than a current stage: once the
// partner picks the order up the live stage becomes "on_the_way" or "arriving".
export function statusToStage(status: string): string {
  switch (status) {
    case "placed":
    case "paid":
      return "placed";
    case "accepted":
      return "confirmed";
    case "preparing":
      return "preparing";
    case "ready":
      return "ready";
    case "rider_assigned":
      return "rider_assigned";
    case "picked_up":
      return "on_the_way";
    case "delivered":
    case "completed":
      return "delivered";
    case "cancelled":
      return "cancelled";
    default:
      return status;
  }
}

export function trackingStepIndex(stage: string): number {
  if (stage === "picked_up") return TRACKING_STEPS.findIndex((step) => step.key === "on_the_way");
  const index = TRACKING_STEPS.findIndex((step) => step.key === stage);
  return index === -1 ? 0 : index;
}

export function formatDistanceKm(km: number | null | undefined): string | null {
  if (km == null || Number.isNaN(km)) return null;
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

export const DELIVERY_MODES: Record<DeliveryMode, { label: string; shortLabel: string }> = {
  walk: { label: "Roadman Walk", shortLabel: "Walk" },
  cycle: { label: "Roadman Cycle", shortLabel: "Cycle" },
  moto: { label: "Roadman Moto", shortLabel: "Moto" },
  drive: { label: "Roadman Drive", shortLabel: "Drive" },
};
