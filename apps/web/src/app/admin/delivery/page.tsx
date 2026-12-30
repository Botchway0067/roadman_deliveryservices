"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BadgeCheck,
  Bike,
  BusFront,
  CarFront,
  CheckCircle2,
  Footprints,
  Info,
  PackageCheck,
  Plus,
  Radio,
  RefreshCw,
  Route,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { AdminPageHeader, AdminTabs, type AdminTabOption } from "@/components/AdminUi";
import { RoleGuard } from "@/components/RoleGuard";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  WorkspaceEmpty,
  WorkspaceError,
  WorkspaceLoading,
  WorkspaceStat,
  WorkspaceStatus,
} from "@/components/WorkspaceUi";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { errorMessage, formatDate, formatPesewas, statusLabel } from "@/lib/workspace";

type DeliveryMode = "walk" | "cycle" | "moto" | "drive";
type PriorityKey = "ECONOMY" | "STANDARD" | "EXPRESS" | "IMMEDIATE";
type PartnerModeStatus = "pending" | "approved" | "rejected" | "suspended";
type DeliverySection = "configuration" | "partners" | "dispatch";
type ConfigSection = "policy" | DeliveryMode;
type Notice = { type: "success" | "error"; message: string } | null;

type DispatchPolicyInput = {
  is_enabled: boolean;
  service_fee_pesewas: number;
  location_max_age_seconds: number;
  location_min_interval_seconds: number;
  active_job_limit: number;
  max_dispatch_seconds: number;
  quote_ttl_seconds: number;
  delivery_pin_ttl_seconds: number;
  ranking_weights: Record<string, number>;
  priority_rules: Record<PriorityKey, Record<string, number>>;
  recommendation_strategy: "eta_then_price" | "price_then_eta" | "balanced";
};

type DispatchZoneInput = {
  key: string;
  label: string;
  radius_km: number;
  wave_size: number;
  offer_timeout_seconds: number;
  sort_order: number;
};

type DeliveryModeConfigInput = {
  mode: DeliveryMode;
  label: string;
  description: string;
  is_active: boolean;
  base_fee_pesewas: number;
  per_km_fee_pesewas: number;
  minimum_fee_pesewas: number;
  partner_share_bps: number;
  max_distance_km: number;
  max_weight_kg: number;
  max_item_count: number;
  max_order_value_pesewas: number;
  average_speed_kmh: number;
  pickup_buffer_minutes: number;
  allowed_package_sizes: string[];
  zones: DispatchZoneInput[];
};

type DispatchPolicyOut = DispatchPolicyInput & { version: number };
type DispatchZoneOut = Omit<DispatchZoneInput, "key"> & { id: string };
type DeliveryModeConfigOut = Omit<DeliveryModeConfigInput, "zones"> & {
  id: string;
  version: number;
  zones: DispatchZoneOut[];
};
type DeliveryConfigOut = { policy: DispatchPolicyOut; modes: DeliveryModeConfigOut[] };

type PartnerModeOut = {
  id: string;
  mode: DeliveryMode;
  status: PartnerModeStatus;
  max_weight_kg: number;
  max_item_count: number;
  allowed_package_sizes: string[];
  licence_reference: string | null;
  insurance_reference: string | null;
  vehicle_reference: string | null;
  reviewed_at: string | null;
};

type AdminPartnerOut = {
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  is_active: boolean;
  is_verified: boolean;
  is_available: boolean;
  active_mode: DeliveryMode | null;
  modes: PartnerModeOut[];
};

type DispatchMonitorOrderOut = {
  order_id: string;
  status: string;
  dispatch_status: "searching" | "offered" | "assigned" | "expired";
  delivery_mode: DeliveryMode | null;
  delivery_priority: "economy" | "standard" | "express" | "immediate" | null;
  dispatch_started_at: string | null;
  dispatch_expires_at: string | null;
  active_offer_count: number;
  completed_wave_count: number;
  rider_name: string | null;
  pickup_address: string | null;
  delivery_address: string;
};

type ReviewTarget =
  | { kind: "config" }
  | { kind: "verification"; partner: AdminPartnerOut; isVerified: boolean }
  | {
      kind: "partner-mode";
      partner: AdminPartnerOut;
      capability: PartnerModeOut;
      status: PartnerModeStatus;
    };

type PendingAction = ReviewTarget & { id: string; confirmLabel: string; busy: boolean; note: string };

const MODE_ORDER: DeliveryMode[] = ["walk", "cycle", "moto", "drive"];
const MODE_ICONS = { walk: Footprints, cycle: Bike, moto: BusFront, drive: CarFront };
const PRIORITIES: PriorityKey[] = ["ECONOMY", "STANDARD", "EXPRESS", "IMMEDIATE"];
const RANKING_FACTORS = [
  ["proximity", "Proximity", "Prefer partners close to the pickup."],
  ["same_building", "Same building", "Prefer partners already at the pickup building."],
  ["response_rate", "Response rate", "Reward consistently responsive partners."],
  ["acceptance_rate", "Acceptance rate", "Reward reliable offer acceptance."],
  ["location_freshness", "Location freshness", "Prefer more recent partner locations."],
] as const;
const PRIORITY_DEFAULTS: Record<PriorityKey, Record<string, number>> = {
  ECONOMY: { fee_multiplier: 0.9, eta_extra_minutes: 15, dispatch_timeout_multiplier: 1.25 },
  STANDARD: { fee_multiplier: 1, eta_extra_minutes: 0, dispatch_timeout_multiplier: 1 },
  EXPRESS: { fee_multiplier: 1.25, eta_extra_minutes: -10, dispatch_timeout_multiplier: 0.8 },
  IMMEDIATE: { fee_multiplier: 1.5, eta_extra_minutes: -20, dispatch_timeout_multiplier: 0.65 },
};
const PARTNER_MODE_STATUSES: PartnerModeStatus[] = ["pending", "approved", "rejected", "suspended"];

function modeLabel(mode: DeliveryMode): string {
  return mode.charAt(0).toUpperCase() + mode.slice(1);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return `${parts[0]?.charAt(0) ?? ""}${parts.length > 1 ? parts[parts.length - 1]?.charAt(0) ?? "" : ""}`.toUpperCase();
}

function copyPolicy(policy: DispatchPolicyInput): DispatchPolicyInput {
  return {
    ...policy,
    active_job_limit: 1,
    ranking_weights: { ...policy.ranking_weights },
    priority_rules: Object.fromEntries(
      PRIORITIES.map((priority) => [priority, { ...(policy.priority_rules[priority] ?? PRIORITY_DEFAULTS[priority]) }]),
    ) as Record<PriorityKey, Record<string, number>>,
  };
}

function copyConfig(config: DeliveryConfigOut): { policy: DispatchPolicyInput; modes: DeliveryModeConfigInput[] } {
  const byMode = new Map(config.modes.map((mode) => [mode.mode, mode]));
  return {
    policy: copyPolicy(config.policy),
    modes: MODE_ORDER.map((mode) => {
      const source = byMode.get(mode);
      if (!source) throw new Error(`The server configuration is missing ${modeLabel(mode)}.`);
      return {
        mode,
        label: source.label,
        description: source.description,
        is_active: source.is_active,
        base_fee_pesewas: source.base_fee_pesewas,
        per_km_fee_pesewas: source.per_km_fee_pesewas,
        minimum_fee_pesewas: source.minimum_fee_pesewas,
        partner_share_bps: source.partner_share_bps,
        max_distance_km: source.max_distance_km,
        max_weight_kg: source.max_weight_kg,
        max_item_count: source.max_item_count,
        max_order_value_pesewas: source.max_order_value_pesewas,
        average_speed_kmh: source.average_speed_kmh,
        pickup_buffer_minutes: source.pickup_buffer_minutes,
        allowed_package_sizes: [...source.allowed_package_sizes],
        zones: source.zones.map((zone) => ({ ...zone, key: zone.id })),
      };
    }),
  };
}

function configurationPayload(
  policy: DispatchPolicyInput,
  modes: DeliveryModeConfigInput[],
): { policy: DispatchPolicyInput; modes: (Omit<DeliveryModeConfigInput, "zones"> & { zones: Omit<DispatchZoneInput, "key">[] })[] } {
  return {
    policy: { ...copyPolicy(policy), active_job_limit: 1 },
    modes: modes.map(({ zones, ...mode }) => ({
      ...mode,
      zones: zones.map((zone) => ({
        label: zone.label,
        radius_km: zone.radius_km,
        wave_size: zone.wave_size,
        offer_timeout_seconds: zone.offer_timeout_seconds,
        sort_order: zone.sort_order,
      })),
    })),
  };
}

function updateMode(
  modes: DeliveryModeConfigInput[],
  name: DeliveryMode,
  update: (mode: DeliveryModeConfigInput) => DeliveryModeConfigInput,
): DeliveryModeConfigInput[] {
  return modes.map((mode) => mode.mode === name ? update(mode) : mode);
}

function numericInput(value: string): number {
  if (value.trim() === "") return Number.NaN;
  return Number(value);
}

function validateConfiguration(policy: DispatchPolicyInput, modes: DeliveryModeConfigInput[]): string | null {
  const finite = (value: number) => Number.isFinite(value);
  const integer = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;
  const between = (value: number, min: number, max: number) => finite(value) && value >= min && value <= max;
  const required = (value: number, min: number, max: number) => finite(value) && value > min && value <= max;

  if (policy.active_job_limit !== 1) return "The active job limit must remain exactly 1.";
  if (!integer(policy.service_fee_pesewas, 0, 100_000)) return "Service fee must be a whole number from 0 to 100,000 pesewas.";
  if (!integer(policy.location_max_age_seconds, 30, 3600)) return "Location maximum age must be 30–3,600 seconds.";
  if (!integer(policy.location_min_interval_seconds, 5, 300)) return "Location minimum interval must be 5–300 seconds.";
  if (!integer(policy.max_dispatch_seconds, 60, 7200)) return "Maximum dispatch time must be 60–7,200 seconds.";
  if (!integer(policy.quote_ttl_seconds, 30, 1800)) return "Quote TTL must be 30–1,800 seconds.";
  if (!integer(policy.delivery_pin_ttl_seconds, 300, 86_400)) return "PIN TTL must be 300–86,400 seconds.";

  const factors = Object.keys(policy.ranking_weights);
  if (factors.length !== RANKING_FACTORS.length || RANKING_FACTORS.some(([key]) => !(key in policy.ranking_weights))) {
    return "Ranking weights must include every supported factor.";
  }
  if (factors.some((key) => !between(policy.ranking_weights[key], 0, 100_000))) {
    return "Ranking weights must be finite, non-negative numbers.";
  }
  if (factors.reduce((total, key) => total + policy.ranking_weights[key], 0) <= 0) {
    return "At least one ranking weight must be positive.";
  }
  for (const priority of PRIORITIES) {
    const rules = policy.priority_rules[priority];
    if (!rules || Object.values(rules).some((value) => !finite(value))) return `${statusLabel(priority)} rules must be finite numbers.`;
    if (rules.fee_multiplier < 0) return `${statusLabel(priority)} fee multiplier cannot be negative.`;
    if (rules.dispatch_timeout_multiplier <= 0) return `${statusLabel(priority)} dispatch timeout multiplier must be positive.`;
  }

  for (const mode of modes) {
    const name = modeLabel(mode.mode);
    if (!mode.label.trim() || mode.label.length > 80) return `${name} needs a label of 1–80 characters.`;
    if (!mode.description.trim() || mode.description.length > 500) return `${name} needs a description of 1–500 characters.`;
    for (const [field, max] of [
      ["base_fee_pesewas", 1_000_000],
      ["per_km_fee_pesewas", 1_000_000],
      ["minimum_fee_pesewas", 1_000_000],
    ] as const) {
      if (!integer(mode[field], 0, max)) return `${name} ${field.replaceAll("_", " ")} must be a whole number from 0 to ${max.toLocaleString()}.`;
    }
    if (!integer(mode.partner_share_bps, 0, 10_000)) return `${name} partner share must be 0–10,000 basis points.`;
    if (!required(mode.max_distance_km, 0, 100)) return `${name} distance limit must be greater than 0 and at most 100 km.`;
    if (!required(mode.max_weight_kg, 0, 500)) return `${name} weight limit must be greater than 0 and at most 500 kg.`;
    if (!integer(mode.max_item_count, 1, 100)) return `${name} item limit must be 1–100.`;
    if (!required(mode.max_order_value_pesewas, 0, 100_000_000)) return `${name} order value limit must be greater than 0 and at most 100,000,000 pesewas.`;
    if (!required(mode.average_speed_kmh, 0, 200)) return `${name} average speed must be greater than 0 and at most 200 km/h.`;
    if (!integer(mode.pickup_buffer_minutes, 0, 120)) return `${name} pickup buffer must be 0–120 minutes.`;
    if (mode.allowed_package_sizes.length < 1 || mode.allowed_package_sizes.length > 10 || mode.allowed_package_sizes.some((size) => !size.trim())) {
      return `${name} needs 1–10 non-empty package sizes, separated by commas.`;
    }
    if (mode.zones.length < 1 || mode.zones.length > 10) return `${name} needs 1–10 dispatch zones.`;
    for (const [index, zone] of mode.zones.entries()) {
      const zoneName = `${name} zone ${index + 1}`;
      if (!zone.label.trim() || zone.label.length > 80) return `${zoneName} needs a label of 1–80 characters.`;
      if (!required(zone.radius_km, 0, 100)) return `${zoneName} radius must be greater than 0 and at most 100 km.`;
      if (!integer(zone.wave_size, 1, 50)) return `${zoneName} wave size must be 1–50.`;
      if (!integer(zone.offer_timeout_seconds, 11, 1800)) return `${zoneName} offer timeout must be 11–1,800 seconds.`;
      if (!integer(zone.sort_order, 0, 20)) return `${zoneName} sort order must be 0–20.`;
    }
    const zones = [...mode.zones].sort((a, b) => a.sort_order - b.sort_order);
    if (new Set(zones.map((zone) => zone.sort_order)).size !== zones.length) return `${name} zone sort orders must be unique.`;
    for (let index = 1; index < zones.length; index += 1) {
      if (zones[index - 1].radius_km >= zones[index].radius_km) {
        return `${name} zone radii must strictly increase in sort order.`;
      }
    }
    if (zones[zones.length - 1].radius_km > mode.max_distance_km) return `${name} outer search radius cannot exceed its distance limit.`;
  }
  return null;
}

function PolicyFields({ policy, onChange }: { policy: DispatchPolicyInput; onChange: (policy: DispatchPolicyInput) => void }) {
  const patch = (update: Partial<DispatchPolicyInput>) => onChange({ ...policy, ...update, active_job_limit: 1 });
  const number = (
    name: Exclude<keyof DispatchPolicyInput, "is_enabled" | "active_job_limit" | "ranking_weights" | "priority_rules" | "recommendation_strategy">,
    label: string,
    min: number,
    max: number,
    hint: string,
    step = 1,
  ) => (
    <label className="auth-field">
      <span className="auth-field-label">{label}<small>{min.toLocaleString()}–{max.toLocaleString()}</small></span>
      <input className="auth-input" type="number" inputMode="numeric" min={min} max={max} step={step} required value={Number.isFinite(policy[name]) ? policy[name] : ""} onChange={(event) => patch({ [name]: numericInput(event.target.value) })} />
      <small className="auth-field-hint">{hint}</small>
    </label>
  );

  return (
    <>
      <section className="panel">
        <div className="panel-header"><div><h2>Global dispatch policy</h2><p>Applies across all four modes. Every edit creates a new policy version.</p></div><span className="status-badge">Job limit: 1</span></div>
        <div className="panel-body">
          <div className="delivery-callout"><Info size={17} /><p><strong>Historical quotes stay immutable.</strong> Quotes retain their policy version, mode version, fees, limits and dispatch snapshot. New settings affect new quotes only; changing the quote TTL does not extend an existing quote.</p></div>
          <div className="auth-form-grid">
            <div className="auth-field auth-form-field-full">
              <span className="auth-field-label">Delivery availability</span>
              <button type="button" className="delivery-toggle-row" role="switch" aria-checked={policy.is_enabled} onClick={() => patch({ is_enabled: !policy.is_enabled })}>
                <span><strong>{policy.is_enabled ? "Delivery operations enabled" : "Delivery operations disabled"}</strong><small>{policy.is_enabled ? "New delivery quotes can be offered." : "New delivery quotes are paused platform-wide."}</small></span>
                <span className="availability-toggle" aria-hidden="true"><span /></span>
              </button>
            </div>
            {number("service_fee_pesewas", "Service fee (pesewas)", 0, 100_000, `${formatPesewas(policy.service_fee_pesewas)} at the current value.`)}
            <label className="auth-field">
              <span className="auth-field-label">Recommendation strategy</span>
              <select className="auth-input" value={policy.recommendation_strategy} onChange={(event) => patch({ recommendation_strategy: event.target.value as DispatchPolicyInput["recommendation_strategy"] })}>
                <option value="eta_then_price">Fastest, then lowest price</option>
                <option value="price_then_eta">Lowest price, then fastest</option>
                <option value="balanced">Balanced time and price</option>
              </select>
              <small className="auth-field-hint">Fragile Drive options still take precedence.</small>
            </label>
            {number("location_max_age_seconds", "Location maximum age (seconds)", 30, 3600, "Partners with older locations are excluded from dispatch.")}
            {number("location_min_interval_seconds", "Location minimum interval (seconds)", 5, 300, "Minimum spacing between partner location updates.")}
            {number("max_dispatch_seconds", "Maximum dispatch time (seconds)", 60, 7200, "Overall search deadline before priority multipliers.")}
            {number("quote_ttl_seconds", "Quote TTL (seconds)", 30, 1800, "Lifetime of newly issued quotes only.")}
            {number("delivery_pin_ttl_seconds", "Delivery PIN TTL (seconds)", 300, 86_400, "Lifetime of a newly issued handover PIN.")}
            <label className="auth-field">
              <span className="auth-field-label">Active job limit<small>Fixed by Phase 1</small></span>
              <input className="auth-input" type="number" value={1} readOnly disabled aria-describedby="active-job-hint" />
              <small className="auth-field-hint" id="active-job-hint">Each partner can hold exactly one active delivery job.</small>
            </label>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-header"><div><h2>Ranking weights</h2><p>Use non-negative values; at least one must be positive.</p></div><span className="status-badge">5 factors</span></div>
        <div className="panel-body auth-form-grid">
          {RANKING_FACTORS.map(([key, label, hint]) => (
            <label className="auth-field" key={key}>
              <span className="auth-field-label">{label}</span>
              <input className="auth-input" type="number" min={0} step="any" required value={Number.isFinite(policy.ranking_weights[key]) ? policy.ranking_weights[key] : ""} onChange={(event) => patch({ ranking_weights: { ...policy.ranking_weights, [key]: numericInput(event.target.value) } })} />
              <small className="auth-field-hint">{hint}</small>
            </label>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-header"><div><h2>Priority rules</h2><p>Priority keys are uppercase to match dispatch snapshots.</p></div><span className="status-badge">4 priorities</span></div>
        <div className="panel-body">
          <div className="delivery-table-wrap">
            <table className="data-table delivery-priority-table">
              <thead><tr><th scope="col">Priority</th><th scope="col">Fee multiplier</th><th scope="col">ETA extra minutes</th><th scope="col">Dispatch timeout multiplier</th></tr></thead>
              <tbody>
                {PRIORITIES.map((priority) => {
                  const rules = policy.priority_rules[priority] ?? PRIORITY_DEFAULTS[priority];
                  const changeRule = (key: string, value: number) => patch({ priority_rules: { ...policy.priority_rules, [priority]: { ...rules, [key]: value } } });
                  return (
                    <tr key={priority}>
                      <th scope="row"><strong>{statusLabel(priority)}</strong><small className="delivery-table-hint">{priority}</small></th>
                      <td><input aria-label={`${statusLabel(priority)} fee multiplier`} className="auth-input delivery-compact-input" type="number" min={0} step="any" required value={Number.isFinite(rules.fee_multiplier) ? rules.fee_multiplier : ""} onChange={(event) => changeRule("fee_multiplier", numericInput(event.target.value))} /></td>
                      <td><input aria-label={`${statusLabel(priority)} ETA extra minutes`} className="auth-input delivery-compact-input" type="number" step="1" required value={Number.isFinite(rules.eta_extra_minutes) ? rules.eta_extra_minutes : ""} onChange={(event) => changeRule("eta_extra_minutes", numericInput(event.target.value))} /></td>
                      <td><input aria-label={`${statusLabel(priority)} dispatch timeout multiplier`} className="auth-input delivery-compact-input" type="number" min={0} step="any" required value={Number.isFinite(rules.dispatch_timeout_multiplier) ? rules.dispatch_timeout_multiplier : ""} onChange={(event) => changeRule("dispatch_timeout_multiplier", numericInput(event.target.value))} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}

function ModeEditor({ mode, version, disabled, onChange }: { mode: DeliveryModeConfigInput; version: number; disabled: boolean; onChange: (mode: DeliveryModeConfigInput) => void }) {
  const newZone = () => {
    const nextOrder = mode.zones.reduce((highest, zone) => Number.isFinite(zone.sort_order) ? Math.max(highest, zone.sort_order) : highest, -1) + 1;
    return { key: `new-${crypto.randomUUID()}`, label: `Zone ${mode.zones.length + 1}`, radius_km: 1, wave_size: 1, offer_timeout_seconds: 45, sort_order: nextOrder };
  };
  const Icon = MODE_ICONS[mode.mode];
  const patch = (update: Partial<DeliveryModeConfigInput>) => onChange({ ...mode, ...update });
  const field = (
    name: "base_fee_pesewas" | "per_km_fee_pesewas" | "minimum_fee_pesewas" | "partner_share_bps" | "max_distance_km" | "max_weight_kg" | "max_item_count" | "max_order_value_pesewas" | "average_speed_kmh" | "pickup_buffer_minutes",
    label: string,
    min: number,
    max: number,
    step = 1,
  ) => (
    <label className="auth-field">
      <span className="auth-field-label">{label}<small>{min.toLocaleString()}–{max.toLocaleString()}</small></span>
      <input className="auth-input" type="number" inputMode={step === 1 ? "numeric" : "decimal"} min={min} max={max} step={step} required disabled={disabled} value={Number.isFinite(mode[name]) ? mode[name] : ""} onChange={(event) => patch({ [name]: numericInput(event.target.value) })} />
    </label>
  );
  const updateZone = (key: string, update: Partial<DispatchZoneInput>) => patch({ zones: mode.zones.map((zone) => zone.key === key ? { ...zone, ...update } : zone) });
  const canAddZone = mode.zones.length < 10 && mode.zones.reduce((highest, zone) => Number.isFinite(zone.sort_order) ? Math.max(highest, zone.sort_order) : highest, -1) < 20;

  return (
    <section className="panel delivery-mode-card">
      <div className="panel-header">
        <div className="delivery-mode-title"><span className="stat-card-icon"><Icon size={18} /></span><div><h2>{modeLabel(mode.mode)} configuration</h2><p>{mode.mode} · version {version}</p></div></div>
        <button type="button" className="delivery-toggle-row delivery-toggle-compact" role="switch" aria-checked={mode.is_active} disabled={disabled} onClick={() => patch({ is_active: !mode.is_active })}>
          <span>{mode.is_active ? "Active" : "Inactive"}</span><span className="availability-toggle" aria-hidden="true"><span /></span>
        </button>
      </div>
      <div className="panel-body">
        <div className="auth-form-grid">
          <label className="auth-field"><span className="auth-field-label">Customer label<small>1–80 characters</small></span><input className="auth-input" maxLength={80} required disabled={disabled} value={mode.label} onChange={(event) => patch({ label: event.target.value })} /></label>
          <label className="auth-field auth-form-field-full"><span className="auth-field-label">Description<small>{mode.description.length}/500 characters</small></span><textarea className="auth-input" maxLength={500} required disabled={disabled} value={mode.description} onChange={(event) => patch({ description: event.target.value })} /></label>
        </div>
        <h3 className="delivery-subheading">Fees and partner compensation</h3>
        <div className="auth-form-grid">
          {field("base_fee_pesewas", "Base fee (pesewas)", 0, 1_000_000)}
          {field("per_km_fee_pesewas", "Per-kilometre fee (pesewas)", 0, 1_000_000)}
          {field("minimum_fee_pesewas", "Minimum delivery fee (pesewas)", 0, 1_000_000)}
          {field("partner_share_bps", "Partner share (basis points)", 0, 10_000)}
        </div>
        <p className="delivery-section-note">10,000 bps = 100%. Current partner share: {(mode.partner_share_bps / 100).toFixed(2)}%.</p>
        <h3 className="delivery-subheading">Eligibility limits</h3>
        <div className="auth-form-grid">
          {field("max_distance_km", "Maximum distance (km)", 0, 100, 0.1)}
          {field("max_weight_kg", "Maximum weight (kg)", 0, 500, 0.1)}
          {field("max_item_count", "Maximum item count", 1, 100)}
          {field("max_order_value_pesewas", "Maximum order value (pesewas)", 0, 100_000_000)}
          <label className="auth-field auth-form-field-full"><span className="auth-field-label">Allowed package sizes<small>Comma-separated · 1–10 values</small></span><input className="auth-input" required disabled={disabled} value={mode.allowed_package_sizes.join(", ")} placeholder="small, medium, large" onChange={(event) => patch({ allowed_package_sizes: event.target.value.split(",").map((size) => size.trim()) })} /><small className="auth-field-hint">Values match customer package size attributes. Common values: small, medium, large, extra_large.</small></label>
        </div>
        <h3 className="delivery-subheading">Speed and pickup</h3>
        <div className="auth-form-grid">
          {field("average_speed_kmh", "Average speed (km/h)", 0, 200, 0.1)}
          {field("pickup_buffer_minutes", "Pickup buffer (minutes)", 0, 120)}
        </div>
        <div className="delivery-zones-heading"><div><h3 className="delivery-subheading">Dispatch zones</h3><p>Sorted by sort order; radii must strictly increase and stay within the distance limit.</p></div><button type="button" className="role-secondary-button" disabled={disabled || !canAddZone} onClick={() => patch({ zones: [...mode.zones, newZone()] })}><Plus size={15} /> Add zone</button></div>
        <div className="delivery-table-wrap">
          <table className="data-table delivery-zone-table">
            <thead><tr><th scope="col">Zone label</th><th scope="col">Radius (km)</th><th scope="col">Wave size</th><th scope="col">Offer timeout (seconds)</th><th scope="col">Sort order</th><th scope="col"><span className="sr-only">Remove</span></th></tr></thead>
            <tbody>
              {mode.zones.map((zone, index) => (
                <tr key={zone.key}>
                  <td><input aria-label={`${modeLabel(mode.mode)} zone ${index + 1} label`} className="auth-input delivery-compact-input" maxLength={80} required disabled={disabled} value={zone.label} onChange={(event) => updateZone(zone.key, { label: event.target.value })} /></td>
                  <td><input aria-label={`${modeLabel(mode.mode)} zone ${index + 1} radius`} className="auth-input delivery-compact-input" type="number" min={0} max={100} step="any" required disabled={disabled} value={Number.isFinite(zone.radius_km) ? zone.radius_km : ""} onChange={(event) => updateZone(zone.key, { radius_km: numericInput(event.target.value) })} /></td>
                  <td><input aria-label={`${modeLabel(mode.mode)} zone ${index + 1} wave size`} className="auth-input delivery-compact-input" type="number" min={1} max={50} required disabled={disabled} value={Number.isFinite(zone.wave_size) ? zone.wave_size : ""} onChange={(event) => updateZone(zone.key, { wave_size: numericInput(event.target.value) })} /></td>
                  <td><input aria-label={`${modeLabel(mode.mode)} zone ${index + 1} offer timeout`} className="auth-input delivery-compact-input" type="number" min={11} max={1800} required disabled={disabled} value={Number.isFinite(zone.offer_timeout_seconds) ? zone.offer_timeout_seconds : ""} onChange={(event) => updateZone(zone.key, { offer_timeout_seconds: numericInput(event.target.value) })} /></td>
                  <td><input aria-label={`${modeLabel(mode.mode)} zone ${index + 1} sort order`} className="auth-input delivery-compact-input" type="number" min={0} max={20} required disabled={disabled} value={Number.isFinite(zone.sort_order) ? zone.sort_order : ""} onChange={(event) => updateZone(zone.key, { sort_order: numericInput(event.target.value) })} /></td>
                  <td><button type="button" className="table-action danger" aria-label={`Remove ${modeLabel(mode.mode)} zone ${index + 1}`} disabled={disabled || mode.zones.length <= 1} onClick={() => patch({ zones: mode.zones.filter((item) => item.key !== zone.key) })}><Trash2 size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function PartnerProfileStatus({ partner }: { partner: AdminPartnerOut }) {
  return (
    <div className="delivery-status-list">
      <WorkspaceStatus status={partner.is_active ? "active" : "inactive"} />
      <WorkspaceStatus status={partner.is_verified ? "verified" : "unverified"} />
      <WorkspaceStatus status={partner.is_available ? "available" : "unavailable"} />
    </div>
  );
}

function PartnerDirectory({
  partners,
  notes,
  setNotes,
  busyAction,
  onVerify,
  onReviewMode,
}: {
  partners: AdminPartnerOut[];
  notes: Record<string, string>;
  setNotes: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  busyAction: PendingAction | null;
  onVerify: (partner: AdminPartnerOut, isVerified: boolean) => void;
  onReviewMode: (partner: AdminPartnerOut, capability: PartnerModeOut, status: PartnerModeStatus) => void;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | PartnerModeStatus>("all");
  const normalized = search.trim().toLowerCase();
  const filtered = partners.filter((partner) => {
    const matchesSearch = [partner.full_name, partner.email, partner.phone ?? ""].some((value) => value.toLowerCase().includes(normalized));
    return matchesSearch && (statusFilter === "all" || partner.modes.some((mode) => mode.status === statusFilter));
  });
  const disabled = busyAction !== null;
  const totalCapabilities = partners.reduce((total, partner) => total + partner.modes.length, 0);
  const capabilityCount = (status: PartnerModeStatus) =>
    partners.reduce((total, partner) => total + partner.modes.filter((mode) => mode.status === status).length, 0);
  const statusTabs: AdminTabOption<"all" | PartnerModeStatus>[] = [
    { value: "all", label: "All modes", count: totalCapabilities },
    ...PARTNER_MODE_STATUSES.map((status) => ({
      value: status,
      label: statusLabel(status),
      count: capabilityCount(status),
    })),
  ];

  return (
    <section className="panel">
      <div className="panel-header"><div><h2>Partner verification and capabilities</h2><p>Account/profile verification and each requested mode are reviewed separately.</p></div><span className="status-badge">{partners.length} partners</span></div>
      <div className="panel-body admin-panel-toolbar">
        <AdminTabs
          options={statusTabs}
          value={statusFilter}
          onChange={setStatusFilter}
          ariaLabel="Filter partners by mode status"
        />
        <div className="admin-toolbar">
          <label className="admin-search">
            <span className="sr-only">Search delivery partners</span>
            <Search size={16} aria-hidden="true" />
            <input type="search" placeholder="Search name, email or phone" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <span className="admin-result-count">{filtered.length} of {partners.length} partners shown</span>
        </div>
      </div>
      {filtered.length === 0 ? (
        <WorkspaceEmpty title={partners.length === 0 ? "No delivery partners yet" : "No matching partners"} description={partners.length === 0 ? "Rider accounts will appear here when they register." : "Try another search or mode status."} icon={Users} />
      ) : (
        <div className="delivery-partner-list">
          {filtered.map((partner) => (
            <article className="delivery-partner-card" key={partner.user_id}>
              <div className="delivery-partner-summary">
                <div className="admin-person">
                  <span className="admin-avatar" aria-hidden="true">{initials(partner.full_name || partner.email)}</span>
                  <div>
                    <strong>{partner.full_name || "Unnamed partner"}</strong>
                    <span>{partner.email}</span>
                    <small>{partner.phone || "No phone number"} · {partner.active_mode ? `Active mode: ${modeLabel(partner.active_mode)}` : "No active mode"}</small>
                  </div>
                </div>
                <div className="delivery-partner-actions"><PartnerProfileStatus partner={partner} /><button type="button" className={`admin-action${partner.is_verified ? " reject" : " approve"}`} disabled={disabled} onClick={() => onVerify(partner, !partner.is_verified)}>{busyAction?.kind === "verification" && busyAction.id === partner.user_id ? "Saving…" : partner.is_verified ? "Remove verification" : "Verify account & profile"}</button></div>
              </div>
              {!partner.is_verified ? (
                <p className="delivery-partner-warning">Account not verified yet. Approve every required KYC document in the <Link href="/admin/verification">Verification centre</Link> before verifying this partner.</p>
              ) : (
                <p className="delivery-partner-hint">Removing verification also marks the rider profile unverified and takes the partner offline.</p>
              )}
              {partner.modes.length === 0 ? (
                <p className="delivery-partner-warning">No rider profile or delivery modes have been submitted. Account verification does not create a mode capability.</p>
              ) : (
                <div className="delivery-mode-reviews">
                  {partner.modes.map((capability) => {
                    const note = notes[capability.id] ?? "";
                    const pending = busyAction?.kind === "partner-mode" && busyAction.id === capability.id;
                    return (
                      <div className="delivery-mode-review" key={capability.id}>
                        {(() => {
                          const ModeIcon = MODE_ICONS[capability.mode];
                          return (
                            <div className="delivery-capability-heading">
                              <div>
                                <span className="delivery-capability-icon" aria-hidden="true"><ModeIcon size={17} /></span>
                                <div>
                                  <strong>{modeLabel(capability.mode)} capability</strong>
                                  <span>Up to {capability.max_weight_kg} kg · {capability.max_item_count} items · {capability.allowed_package_sizes.join(", ")}</span>
                                </div>
                              </div>
                              <WorkspaceStatus status={capability.status} />
                            </div>
                          );
                        })()}
                        <dl className="delivery-reference-list">
                          <div><dt>Licence</dt><dd>{capability.licence_reference || "Not supplied"}</dd></div>
                          <div><dt>Insurance</dt><dd>{capability.insurance_reference || "Not supplied"}</dd></div>
                          <div><dt>Vehicle</dt><dd>{capability.vehicle_reference || "Not supplied"}</dd></div>
                          <div><dt>Last reviewed</dt><dd>{capability.reviewed_at ? formatDate(capability.reviewed_at) : "Not reviewed"}</dd></div>
                        </dl>
                        <label className="auth-field"><span className="auth-field-label">Review note<small>Optional · {note.length}/255 · stored in the audit log</small></span><input className="auth-input" maxLength={255} value={note} placeholder="Reason for this decision" onChange={(event) => setNotes((current) => ({ ...current, [capability.id]: event.target.value }))} /></label>
                        <div className="delivery-review-buttons" role="group" aria-label={`${modeLabel(capability.mode)} review actions`}>
                          {PARTNER_MODE_STATUSES.map((status) => <button key={status} type="button" className={`admin-action${status === "approved" ? " approve" : status === "rejected" || status === "suspended" ? " reject" : ""}`} disabled={disabled || capability.status === status} onClick={() => onReviewMode(partner, capability, status)}>{pending && busyAction?.kind === "partner-mode" && busyAction.status === status ? "Saving…" : statusLabel(status)}</button>)}
                        </div>
                        {(capability.status === "rejected" || capability.status === "suspended") && partner.active_mode === capability.mode && <p className="delivery-partner-warning">This was the active mode; the partner will be taken offline when the decision is saved.</p>}
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function timestamp(value: string | null): string {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Invalid date" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

const DISPATCH_STATUSES: DispatchMonitorOrderOut["dispatch_status"][] = ["searching", "offered", "assigned", "expired"];

function DispatchMonitor({ orders, isFetching, onRefresh }: { orders: DispatchMonitorOrderOut[]; isFetching: boolean; onRefresh: () => void }) {
  const [statusFilter, setStatusFilter] = useState<"all" | DispatchMonitorOrderOut["dispatch_status"]>("all");
  const [search, setSearch] = useState("");
  const normalized = search.trim().toLowerCase();
  const filtered = orders.filter((order) => {
    const matchesStatus = statusFilter === "all" || order.dispatch_status === statusFilter;
    const matchesSearch = [order.order_id, order.rider_name ?? "", order.pickup_address ?? "", order.delivery_address].some((value) => value.toLowerCase().includes(normalized));
    return matchesStatus && matchesSearch;
  });
  const activeOffers = orders.reduce((total, order) => total + order.active_offer_count, 0);
  const completedWaves = orders.reduce((total, order) => total + order.completed_wave_count, 0);
  const statusTabs: AdminTabOption<"all" | DispatchMonitorOrderOut["dispatch_status"]>[] = [
    { value: "all", label: "All dispatches", count: orders.length },
    ...DISPATCH_STATUSES.map((status) => ({
      value: status,
      label: statusLabel(status),
      count: orders.filter((order) => order.dispatch_status === status).length,
    })),
  ];

  return (
    <>
      <div className="admin-stat-grid">
        <WorkspaceStat label="Recent dispatches" value={orders.length} detail="Latest 100 matching orders" icon={Activity} />
        <WorkspaceStat label="Searching" value={orders.filter((order) => order.dispatch_status === "searching").length} detail="Awaiting partner assignment" icon={Search} />
        <WorkspaceStat label="Pending offers" value={activeOffers} detail="Across visible orders" icon={Radio} />
        <WorkspaceStat label="Completed waves" value={completedWaves} detail="Across visible orders" icon={PackageCheck} />
      </div>
      <section className="panel">
        <div className="panel-header"><div><h2>Live dispatch queue</h2><p>Polling every 10 seconds. Times, offers, waves and assignments update automatically.</p></div><button type="button" className="role-secondary-button" disabled={isFetching} onClick={onRefresh}><RefreshCw size={15} className={isFetching ? "animate-spin" : undefined} /> Refresh now</button></div>
        <div className="panel-body admin-panel-toolbar">
          <AdminTabs
            options={statusTabs}
            value={statusFilter}
            onChange={setStatusFilter}
            ariaLabel="Filter dispatch orders by status"
          />
          <div className="admin-toolbar">
            <label className="admin-search">
              <span className="sr-only">Search dispatch orders</span>
              <Search size={16} aria-hidden="true" />
              <input type="search" placeholder="Search order, rider or address" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <span className="delivery-polling-label"><span className="status-dot" />{isFetching ? "Updating…" : "Auto-poll active"}</span>
            <span className="admin-result-count">{filtered.length} of {orders.length} shown</span>
          </div>
        </div>
        {filtered.length === 0 ? <WorkspaceEmpty title={orders.length === 0 ? "No recent dispatches" : "No matching dispatches"} description={orders.length === 0 ? "Orders with delivery quotes will appear here when dispatch starts." : "Try another status or search."} icon={Radio} /> : (
          <div className="data-table-wrap">
            <table className="data-table delivery-dispatch-table">
              <thead><tr><th scope="col">Order / status</th><th scope="col">Mode / priority</th><th scope="col">Offers / waves</th><th scope="col">Dispatch times</th><th scope="col">Rider</th><th scope="col">Addresses</th></tr></thead>
              <tbody>
                {filtered.map((order) => (
                  <tr key={order.order_id}>
                    <td><strong title={order.order_id}>{order.order_id.slice(0, 8)}…</strong><WorkspaceStatus status={order.dispatch_status} /><small className="delivery-table-hint">Order: {statusLabel(order.status)}</small></td>
                    <td><strong>{order.delivery_mode ? modeLabel(order.delivery_mode) : "Not set"}</strong><small className="delivery-table-hint">{order.delivery_priority ? statusLabel(order.delivery_priority) : "No priority"}</small></td>
                    <td><strong>{order.active_offer_count} active offers</strong><small className="delivery-table-hint">{order.completed_wave_count} completed waves</small></td>
                    <td><span>Started: {timestamp(order.dispatch_started_at)}</span><small className="delivery-table-hint">Expires: {timestamp(order.dispatch_expires_at)}</small></td>
                    <td><strong>{order.rider_name || "Unassigned"}</strong></td>
                    <td><span className="delivery-address"><small>Pickup</small>{order.pickup_address || "Not set"}</span><span className="delivery-address"><small>Delivery</small>{order.delivery_address}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function ConfirmationDialog({
  action,
  onCancel,
  onConfirm,
}: {
  action: PendingAction;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const consequence = action.kind === "config"
    ? "This increments the policy version and all four mode versions. Existing quotes and their snapshots will not change."
    : action.kind === "verification"
      ? action.isVerified
        ? "The partner account and rider profile will be verified. Each delivery mode still needs its own approval."
        : "The partner account and profile will be unverified, and the partner will be taken offline."
      : action.status === "approved"
        ? "This partner will be eligible for this mode, subject to account verification, availability, location and job limits."
        : action.status === "suspended"
          ? "This capability will be suspended. If it is the active mode, the partner will be taken offline and their active mode cleared."
          : action.status === "rejected"
            ? "This capability will be rejected. If it is the active mode, the partner will be taken offline and their active mode cleared."
            : "This capability will return to pending review and cannot be used for dispatch.";
  const title = action.kind === "config" ? "Publish delivery configuration?" : action.kind === "verification" ? `${action.isVerified ? "Verify" : "Remove verification from"} ${action.partner.full_name || action.partner.email}?` : `Set ${modeLabel(action.capability.mode)} to ${statusLabel(action.status)}?`;

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !action.busy) onCancel();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [action.busy, onCancel]);

  return (
    <div className="delivery-dialog-backdrop" role="presentation">
      <section className="delivery-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delivery-confirm-title" aria-describedby="delivery-confirm-description">
        <div className="delivery-dialog-icon"><ShieldCheck size={22} /></div>
        <h2 id="delivery-confirm-title">{title}</h2>
        <p id="delivery-confirm-description">{consequence}</p>
        {action.kind === "partner-mode" && <p className="delivery-dialog-note">Audit note: {action.note.trim() || "None"}</p>}
        <div className="delivery-dialog-actions"><button type="button" className="role-secondary-button" disabled={action.busy} onClick={onCancel}><X size={15} /> Cancel</button><button type="button" className="role-primary-button" disabled={action.busy} onClick={onConfirm}>{action.busy ? "Saving…" : action.confirmLabel}</button></div>
      </section>
    </div>
  );
}

export default function AdminDeliveryPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = user?.role === "admin";
  const [section, setSection] = useState<DeliverySection>("configuration");
  const [configSection, setConfigSection] = useState<ConfigSection>("policy");
  const [notice, setNotice] = useState<Notice>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [draft, setDraft] = useState<ReturnType<typeof copyConfig> | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const configQuery = useQuery({
    queryKey: ["admin", "delivery", "config"],
    queryFn: async () => {
      const { data } = await api.get<DeliveryConfigOut>("/admin/delivery/config");
      return data;
    },
    enabled: isAdmin && section === "configuration",
  });
  const partnersQuery = useQuery({
    queryKey: ["admin", "delivery", "partners"],
    queryFn: async () => {
      const { data } = await api.get<AdminPartnerOut[]>("/admin/partners");
      return data;
    },
    enabled: isAdmin && section === "partners",
  });
  const dispatchQuery = useQuery({
    queryKey: ["admin", "delivery", "dispatch"],
    queryFn: async () => {
      const { data } = await api.get<DispatchMonitorOrderOut[]>("/admin/dispatch");
      return data;
    },
    enabled: isAdmin && section === "dispatch",
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
  });

  const config = configQuery.data;
  const savedDraft = config ? copyConfig(config) : null;
  const activeDraft = draft ?? savedDraft;
  const savedSignature = savedDraft ? JSON.stringify(configurationPayload(savedDraft.policy, savedDraft.modes)) : null;
  const currentSignature = activeDraft ? JSON.stringify(configurationPayload(activeDraft.policy, activeDraft.modes)) : null;
  const hasChanges = draft !== null && currentSignature !== savedSignature;
  const invalidMessage = activeDraft ? validateConfiguration(activeDraft.policy, activeDraft.modes) : null;
  const busy = pendingAction !== null;
  const partners = partnersQuery.data ?? [];
  const verifiedPartners = partners.filter((partner) => partner.is_verified).length;
  const pendingReviews = partners.reduce((total, partner) => total + partner.modes.filter((mode) => mode.status === "pending").length, 0);
  const dispatchOrders = dispatchQuery.data ?? [];
  const searchingDispatches = dispatchOrders.filter((order) => order.dispatch_status === "searching" || order.dispatch_status === "offered").length;

  const policyChanged = Boolean(activeDraft && savedDraft && JSON.stringify(activeDraft.policy) !== JSON.stringify(savedDraft.policy));
  const modeChanged = (name: DeliveryMode) => {
    if (!activeDraft || !savedDraft) return false;
    const current = activeDraft.modes.find((mode) => mode.mode === name);
    const saved = savedDraft.modes.find((mode) => mode.mode === name);
    return JSON.stringify(current) !== JSON.stringify(saved);
  };
  const configTabs: AdminTabOption<ConfigSection>[] = config && activeDraft ? [
    {
      value: "policy",
      label: "Global policy",
      icon: ShieldCheck,
      hint: policyChanged ? "edited" : `v${config.policy.version}`,
    },
    ...MODE_ORDER.map((name) => {
      const savedMode = config.modes.find((mode) => mode.mode === name);
      return {
        value: name as ConfigSection,
        label: modeLabel(name),
        icon: MODE_ICONS[name],
        hint: `v${savedMode?.version ?? 0}${modeChanged(name) ? " · edited" : ""}`,
      };
    }),
  ] : [];
  const selectedConfigMode = configSection === "policy"
    ? null
    : activeDraft?.modes.find((mode) => mode.mode === configSection) ?? null;

  const sectionTabs: AdminTabOption<DeliverySection>[] = [
    { value: "configuration", label: "Configuration", icon: ShieldCheck },
    {
      value: "partners",
      label: "Partners",
      icon: Users,
      count: partnersQuery.data ? pendingReviews : undefined,
    },
    {
      value: "dispatch",
      label: "Dispatch monitor",
      icon: Radio,
      count: dispatchQuery.data ? searchingDispatches : undefined,
    },
  ];

  const startReview = (target: ReviewTarget, note = "") => {
    setReviewError(null);
    setNotice(null);
    setPendingAction({
      ...target,
      id: target.kind === "verification" ? target.partner.user_id : target.kind === "partner-mode" ? target.capability.id : "delivery-config",
      confirmLabel: target.kind === "config" ? "Confirm & publish" : "Confirm decision",
      busy: false,
      note,
    });
  };

  const configMutation = useMutation({
    mutationFn: async () => {
      if (!activeDraft) throw new Error("Configuration is not loaded.");
      const { data } = await api.put<DeliveryConfigOut>("/admin/delivery/config", configurationPayload(activeDraft.policy, activeDraft.modes));
      return data;
    },
  });
  const verificationMutation = useMutation({
    mutationFn: async ({ userId, isVerified }: { userId: string; isVerified: boolean }) => {
      const { data } = await api.patch<AdminPartnerOut>(`/admin/partners/${userId}/verification`, { is_verified: isVerified });
      return data;
    },
  });
  const modeMutation = useMutation({
    mutationFn: async ({ modeId, status, note }: { modeId: string; status: PartnerModeStatus; note: string }) => {
      const { data } = await api.patch<AdminPartnerOut>(`/admin/partners/modes/${modeId}`, { status, note: note.trim() || null });
      return data;
    },
  });

  const replacePartner = (updated: AdminPartnerOut) => {
    queryClient.setQueryData<AdminPartnerOut[]>(["admin", "delivery", "partners"], (current) => current?.map((partner) => partner.user_id === updated.user_id ? updated : partner));
  };
  const closeReview = () => {
    if (!pendingAction?.busy) setPendingAction(null);
  };
  const confirmAction = () => {
    const action = pendingAction;
    if (!action || action.busy) return;
    setPendingAction({ ...action, busy: true });
    setReviewError(null);
    if (action.kind === "config") {
      configMutation.mutate(undefined, {
        onSuccess: (updated) => {
          queryClient.setQueryData<DeliveryConfigOut>(["admin", "delivery", "config"], updated);
          setDraft(copyConfig(updated));
          setPendingAction(null);
          setNotice({ type: "success", message: `Published policy v${updated.policy.version}. All four mode versions were incremented; historical quotes remain unchanged.` });
        },
        onError: (error) => {
          setPendingAction(null);
          setReviewError(errorMessage(error));
        },
      });
      return;
    }
    if (action.kind === "verification") {
      verificationMutation.mutate({ userId: action.partner.user_id, isVerified: action.isVerified }, {
        onSuccess: (updated) => {
          replacePartner(updated);
          setPendingAction(null);
          setNotice({ type: "success", message: `${updated.full_name || updated.email} is now ${updated.is_verified ? "verified" : "unverified"}.` });
        },
        onError: (error) => {
          setPendingAction(null);
          setReviewError(errorMessage(error));
        },
      });
      return;
    }
    modeMutation.mutate({ modeId: action.capability.id, status: action.status, note: action.note }, {
      onSuccess: (updated) => {
        replacePartner(updated);
        setPendingAction(null);
        setNotes((current) => ({ ...current, [action.capability.id]: "" }));
        setNotice({ type: "success", message: `${action.partner.full_name || action.partner.email}: ${modeLabel(action.capability.mode)} is now ${statusLabel(action.status)}.` });
      },
      onError: (error) => {
        setPendingAction(null);
        setReviewError(errorMessage(error));
      },
    });
  };

  const submitConfiguration = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeDraft) return;
    setNotice(null);
    const validationMessage = validateConfiguration(activeDraft.policy, activeDraft.modes);
    if (validationMessage) {
      setReviewError(validationMessage);
      return;
    }
    startReview({ kind: "config" });
  };

  return (
    <RoleGuard role="admin">
      <WorkspaceShell role="admin">
        <div className="stack">
          <AdminPageHeader
            title="Delivery operations"
            description="Version delivery policy, review partner capabilities and monitor live dispatch from one workspace."
            icon={Route}
            backHref="/admin"
          />

          {notice?.type === "success" ? <div className="success-banner" role="status"><CheckCircle2 size={17} />{notice.message}</div> : null}
          {reviewError ? <WorkspaceError message={reviewError} /> : null}

          <div className="delivery-section-tabs">
            <AdminTabs
              options={sectionTabs}
              value={section}
              onChange={(value) => { setSection(value); setNotice(null); setReviewError(null); }}
              ariaLabel="Delivery operations sections"
              disabled={busy}
            />
          </div>

          {section === "configuration" ? (
            <div>
              {configQuery.isLoading || (!draft && configQuery.isFetching) ? <section className="panel"><WorkspaceLoading /></section> : configQuery.isError ? (
                <section className="panel"><div className="panel-body"><WorkspaceError message={`Could not load delivery configuration: ${errorMessage(configQuery.error)}`} /><button type="button" className="role-secondary-button" onClick={() => void configQuery.refetch()}><RefreshCw size={15} /> Retry configuration</button></div></section>
              ) : config && activeDraft ? (
                <form className="delivery-config-form" onSubmit={submitConfiguration} noValidate>
                  <div className="admin-stat-grid">
                    <WorkspaceStat label="Policy version" value={`v${config.policy.version}`} detail={hasChanges ? "Unpublished changes" : "Published configuration"} icon={ShieldCheck} />
                    {config.modes.map((mode) => <WorkspaceStat key={mode.mode} label={`${modeLabel(mode.mode)} version`} value={`v${mode.version}`} detail={mode.is_active ? "Active mode" : "Inactive mode"} icon={MODE_ICONS[mode.mode]} />)}
                  </div>
                  <div className="delivery-version-banner"><Info size={16} /><span>Policy v{config.policy.version} · {config.modes.map((mode) => `${modeLabel(mode.mode)} v${mode.version}`).join(" · ")}</span><span>{hasChanges ? "Draft differs from published" : "No unpublished changes"}</span></div>
                  {invalidMessage ? <WorkspaceError message={invalidMessage} /> : null}
                  <div className="delivery-config-tabs">
                    <AdminTabs
                      options={configTabs}
                      value={configSection}
                      onChange={setConfigSection}
                      ariaLabel="Configure global policy or a delivery mode"
                      disabled={busy}
                    />
                  </div>
                  {configSection === "policy" ? (
                    <PolicyFields policy={activeDraft.policy} onChange={(policy) => { setDraft((current) => { const base = current ?? activeDraft; return { ...base, policy }; }); setReviewError(null); }} />
                  ) : selectedConfigMode ? (
                    <ModeEditor key={selectedConfigMode.mode} mode={selectedConfigMode} version={config.modes.find((saved) => saved.mode === selectedConfigMode.mode)?.version ?? 0} disabled={busy} onChange={(updated) => { setDraft((current) => { const base = current ?? activeDraft; return { ...base, modes: updateMode(base.modes, selectedConfigMode.mode, () => updated) }; }); setReviewError(null); }} />
                  ) : null}
                  <section className="panel delivery-publish-bar">
                    <div><strong>{hasChanges ? "Ready to publish a new version" : "Configuration matches the published version"}</strong><p>Publishing sends the complete policy and all four modes together. Active job limit stays at 1.</p></div>
                    <div className="workspace-heading-actions"><button type="button" className="role-secondary-button" disabled={!hasChanges || busy} onClick={() => { setDraft(copyConfig(config)); setReviewError(null); }}>Discard changes</button><button type="submit" className="role-primary-button" disabled={!hasChanges || busy || invalidMessage !== null}><Save size={16} /> Review & publish</button></div>
                  </section>
                </form>
              ) : null}
            </div>
          ) : null}

          {section === "partners" ? (
            <div>
              <div className="admin-stat-grid"><WorkspaceStat label="Delivery partners" value={partners.length} detail="All rider accounts" icon={Users} /><WorkspaceStat label="Verified profiles" value={verifiedPartners} detail={`${partners.length - verifiedPartners} awaiting verification`} icon={BadgeCheck} /><WorkspaceStat label="Pending mode reviews" value={pendingReviews} detail="Capability decisions needed" icon={ShieldCheck} /><WorkspaceStat label="Available partners" value={partners.filter((partner) => partner.is_available).length} detail="Currently marked available" icon={Activity} /></div>
              {partnersQuery.isLoading ? <section className="panel"><WorkspaceLoading /></section> : partnersQuery.isError ? <section className="panel"><div className="panel-body"><WorkspaceError message={`Could not load delivery partners: ${errorMessage(partnersQuery.error)}`} /><button type="button" className="role-secondary-button" onClick={() => void partnersQuery.refetch()}><RefreshCw size={15} /> Retry partners</button></div></section> : <PartnerDirectory partners={partners} notes={notes} setNotes={setNotes} busyAction={pendingAction} onVerify={(partner, isVerified) => startReview({ kind: "verification", partner, isVerified })} onReviewMode={(partner, capability, status) => startReview({ kind: "partner-mode", partner, capability, status }, notes[capability.id] ?? "")} />}
            </div>
          ) : null}

          {section === "dispatch" ? (
            <div>
              {dispatchQuery.isLoading ? <section className="panel"><WorkspaceLoading /></section> : dispatchQuery.isError ? <section className="panel"><div className="panel-body"><WorkspaceError message={`Could not load dispatch monitor: ${errorMessage(dispatchQuery.error)}`} /><button type="button" className="role-secondary-button" onClick={() => void dispatchQuery.refetch()}><RefreshCw size={15} /> Retry monitor</button></div></section> : <DispatchMonitor orders={dispatchQuery.data ?? []} isFetching={dispatchQuery.isFetching} onRefresh={() => void dispatchQuery.refetch()} />}
              {dispatchQuery.data ? <p className="delivery-updated-at">Last successful update: {formatDate(new Date(dispatchQuery.dataUpdatedAt).toISOString())}</p> : null}
            </div>
          ) : null}
        </div>
        {pendingAction ? <ConfirmationDialog action={pendingAction} onCancel={closeReview} onConfirm={confirmAction} /> : null}
      </WorkspaceShell>
    </RoleGuard>
  );
}
