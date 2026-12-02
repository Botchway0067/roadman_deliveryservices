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

export type DeliveryTracking = {
  order_id: string;
  status: string;
  delivery_mode: DeliveryMode | null;
  delivery_priority: DeliveryPriority | null;
  dispatch_status: DispatchStatus;
  estimated_delivery_minutes: number | null;
  partner_name: string | null;
  partner_mode: DeliveryMode | null;
  partner_latitude: number | null;
  partner_longitude: number | null;
  partner_location_updated_at: string | null;
  pickup_latitude: number | null;
  pickup_longitude: number | null;
  delivery_latitude: number | null;
  delivery_longitude: number | null;
  delivered_at: string | null;
};

export const DELIVERY_MODES: Record<DeliveryMode, { label: string; shortLabel: string }> = {
  walk: { label: "Roadman Walk", shortLabel: "Walk" },
  cycle: { label: "Roadman Cycle", shortLabel: "Cycle" },
  moto: { label: "Roadman Moto", shortLabel: "Moto" },
  drive: { label: "Roadman Drive", shortLabel: "Drive" },
};
