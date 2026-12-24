"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardList,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Package,
  ReceiptText,
  Store,
  WalletCards,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { VendorRequestInbox } from "@/components/VendorRequestInbox";
import { VerificationPanel } from "@/components/VerificationPanel";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  WorkspaceEmpty,
  WorkspaceError,
  WorkspaceHero,
  WorkspaceLoading,
  WorkspaceStat,
  WorkspaceStatus,
} from "@/components/WorkspaceUi";
import { api } from "@/lib/api";
import { vendorCategoryLabel, type VendorCategory } from "@/lib/marketplace";
import { errorMessage, formatDate, formatPesewas, statusLabel } from "@/lib/workspace";

type VendorOrderStatus =
  | "placed"
  | "paid"
  | "accepted"
  | "preparing"
  | "ready"
  | "rider_assigned"
  | "picked_up"
  | "delivered"
  | "completed"
  | "cancelled"
  | "payment_failed"
  | "refunded"
  | "disputed";

type VendorOrderItem = {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price_pesewas: number;
  line_total_pesewas: number;
};

type VendorOrder = {
  id: string;
  status: VendorOrderStatus;
  subtotal_pesewas: number;
  delivery_fee_pesewas: number;
  service_fee_pesewas: number;
  total_pesewas: number;
  delivery_address: string;
  delivery_notes: string | null;
  items: VendorOrderItem[];
  created_at: string | null;
};

type PickupProfile = {
  address: string | null;
  pickup_latitude: number | null;
  pickup_longitude: number | null;
  pickup_landmark: string | null;
  pickup_instructions: string | null;
  building_name: string | null;
  building_reference: string | null;
  compound_name: string | null;
};

type VendorProfile = PickupProfile & {
  id: string;
  name: string;
  category: VendorCategory;
  slug: string;
  description: string | null;
  image_url: string | null;
  commission_rate: number | string;
  is_active: boolean;
  is_verified: boolean;
};

type PickupDraft = Record<keyof PickupProfile, string>;

type OrderTransition = {
  label: string;
  status: VendorOrderStatus;
  icon: LucideIcon;
};

const ACTIVE_STATUSES = new Set<VendorOrderStatus>([
  "placed",
  "paid",
  "accepted",
  "preparing",
  "ready",
  "rider_assigned",
  "picked_up",
]);

const CLOSED_STATUSES = new Set<VendorOrderStatus>([
  "delivered",
  "completed",
  "cancelled",
  "payment_failed",
  "refunded",
  "disputed",
]);

const CANCELLABLE_STATUSES = new Set<VendorOrderStatus>([
  "placed",
  "paid",
  "accepted",
  "preparing",
]);

const NEXT_STATUS: Partial<Record<VendorOrderStatus, OrderTransition>> = {
  placed: { label: "Accept order", status: "accepted", icon: CheckCircle2 },
  paid: { label: "Accept order", status: "accepted", icon: CheckCircle2 },
  accepted: { label: "Start fulfilment", status: "preparing", icon: ClipboardList },
  preparing: { label: "Mark ready", status: "ready", icon: Package },
};

function shortOrderId(id: string) {
  return id.slice(0, 8).toUpperCase();
}

function orderItemsSummary(order: VendorOrder) {
  if (order.items.length === 0) return "No items";
  return order.items
    .map((item) => `${item.quantity}× ${item.product_name}`)
    .join(", ");
}

function orderItemCount(order: VendorOrder) {
  return order.items.reduce((total, item) => total + item.quantity, 0);
}

function pickupDraftFrom(profile: PickupProfile): PickupDraft {
  return {
    address: profile.address ?? "",
    pickup_latitude: profile.pickup_latitude?.toString() ?? "",
    pickup_longitude: profile.pickup_longitude?.toString() ?? "",
    pickup_landmark: profile.pickup_landmark ?? "",
    pickup_instructions: profile.pickup_instructions ?? "",
    building_name: profile.building_name ?? "",
    building_reference: profile.building_reference ?? "",
    compound_name: profile.compound_name ?? "",
  };
}

function normalizeDraft(draft: PickupDraft) {
  return JSON.stringify(
    Object.entries(draft).map(([field, value]) => [
      field,
      field === "pickup_latitude" || field === "pickup_longitude" ? Number(value || 0) : value,
    ]),
  );
}

function pickupValidationError(draft: PickupDraft): string | null {
  const limits: Partial<Record<keyof PickupProfile, number>> = {
    address: 255,
    pickup_landmark: 255,
    pickup_instructions: 1000,
    building_name: 160,
    building_reference: 80,
    compound_name: 160,
  };
  for (const [field, limit] of Object.entries(limits) as [keyof PickupProfile, number][]) {
    if (draft[field].length > limit) return `${field.replaceAll("_", " ")} must be ${limit} characters or fewer.`;
  }

  const hasLatitude = draft.pickup_latitude.trim() !== "";
  const hasLongitude = draft.pickup_longitude.trim() !== "";
  if (hasLatitude !== hasLongitude) return "Enter both pickup latitude and longitude, or clear both fields.";
  if (hasLatitude) {
    const latitude = Number(draft.pickup_latitude.trim());
    const longitude = Number(draft.pickup_longitude.trim());
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      return "Pickup latitude must be between -90 and 90.";
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return "Pickup longitude must be between -180 and 180.";
    }
    if (latitude === 0 && longitude === 0) return "A real pickup location is required; 0, 0 cannot be saved.";
  }
  return null;
}

export default function VendorPage() {
  return (
    <RoleGuard role="vendor">
      <WorkspaceShell role="vendor">
        <VendorOverviewContent />
      </WorkspaceShell>
    </RoleGuard>
  );
}

function VendorOverviewContent() {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);
  const [pickupDraft, setPickupDraft] = useState<PickupDraft | null>(null);
  const [pickupError, setPickupError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const profileQuery = useQuery({
    queryKey: ["vendor-profile"],
    queryFn: async () => {
      const { data } = await api.get<VendorProfile>("/vendor/profile");
      return data;
    },
    staleTime: 60_000,
  });

  const ordersQuery = useQuery({
    queryKey: ["vendor-orders"],
    queryFn: async () => {
      const { data } = await api.get<VendorOrder[]>("/vendor/orders");
      return data;
    },
    staleTime: 10_000,
    refetchInterval: 15_000,
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: VendorOrderStatus }) => {
      const { data } = await api.patch<VendorOrder>(`/vendor/orders/${id}/status`, { status });
      return data;
    },
    onMutate: () => setNotice(null),
    onSuccess: (updatedOrder) => {
      queryClient.setQueryData<VendorOrder[]>(["vendor-orders"], (current) =>
        current?.map((order) => (order.id === updatedOrder.id ? updatedOrder : order)),
      );
      setNotice(`Order #${shortOrderId(updatedOrder.id)} moved to ${statusLabel(updatedOrder.status)}.`);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ["vendor-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["vendor-products"] }),
      ]);
    },
  });

  const updatePickup = useMutation({
    mutationFn: async (payload: PickupProfile) => {
      const { data } = await api.patch<VendorProfile>("/vendor/profile/pickup", payload);
      return data;
    },
    onMutate: () => {
      setNotice(null);
      setPickupError(null);
    },
    onSuccess: (updatedProfile) => {
      queryClient.setQueryData<VendorProfile>(["vendor-profile"], updatedProfile);
      setPickupDraft(pickupDraftFrom(updatedProfile));
      setNotice("Pickup location and instructions saved.");
      return queryClient.invalidateQueries({ queryKey: ["vendor-profile"] });
    },
  });

  const profile = profileQuery.data;
  const savedPickup = profile ? pickupDraftFrom(profile) : null;
  const pickupChanged = Boolean(
    pickupDraft && savedPickup && normalizeDraft(pickupDraft) !== normalizeDraft(savedPickup),
  );

  const updatePickupDraft = (field: keyof PickupDraft, value: string) => {
    setPickupDraft((current) => {
      const draft = current ?? savedPickup;
      return draft ? { ...draft, [field]: value } : current;
    });
    setPickupError(null);
  };

  const capturePickupLocation = () => {
    setPickupError(null);
    if (!("geolocation" in navigator)) {
      setPickupError("Location is not supported by this browser. Enter coordinates manually instead.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = position.coords.latitude.toFixed(6);
        const longitude = position.coords.longitude.toFixed(6);
        setPickupDraft((current) => {
          const draft = current ?? savedPickup;
          return draft
            ? { ...draft, pickup_latitude: latitude, pickup_longitude: longitude }
            : current;
        });
        setLocating(false);
      },
      () => {
        setLocating(false);
        setPickupError("Could not access your current location. Allow location access or enter coordinates manually.");
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  };

  const savePickup = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pickupDraft) return;
    const validationError = pickupValidationError(pickupDraft);
    if (validationError) {
      setPickupError(validationError);
      return;
    }
    const textValue = (field: keyof PickupDraft) => pickupDraft[field].trim() || null;
    updatePickup.mutate({
      address: textValue("address"),
      pickup_latitude: pickupDraft.pickup_latitude.trim() ? Number(pickupDraft.pickup_latitude) : null,
      pickup_longitude: pickupDraft.pickup_longitude.trim() ? Number(pickupDraft.pickup_longitude) : null,
      pickup_landmark: textValue("pickup_landmark"),
      pickup_instructions: textValue("pickup_instructions"),
      building_name: textValue("building_name"),
      building_reference: textValue("building_reference"),
      compound_name: textValue("compound_name"),
    });
  };

  const orders = ordersQuery.data ?? [];
  const ordersReady = ordersQuery.isSuccess;
  const activeOrders = orders.filter((order) => ACTIVE_STATUSES.has(order.status));
  const closedOrders = orders.filter((order) => CLOSED_STATUSES.has(order.status)).slice(0, 8);
  const deliveredOrders = orders.filter(
    (order) => order.status === "delivered" || order.status === "completed",
  );
  const deliveredValue = deliveredOrders.reduce((total, order) => total + order.total_pesewas, 0);

  const heading = (
    <WorkspaceHero
      eyebrow={`Vendor workspace${profile ? ` · ${vendorCategoryLabel(profile.category)}` : ""}`}
      title={profile?.name ?? "Store overview"}
      description="Track incoming orders, fulfilment and delivered order value while keeping your storefront ready for riders."
      icon={Store}
      signals={[
        {
          label: "Store status",
          value: profileQuery.isLoading ? "—" : profile?.is_verified ? "Verified" : "Pending",
          detail: profile ? (profile.is_verified ? "Live on marketplace" : "Awaiting admin review") : "Loading storefront",
        },
        {
          label: "Pickup pin",
          value: profileQuery.isLoading ? "—" : profile?.pickup_latitude != null ? "Ready" : "Missing",
          detail: profile?.pickup_latitude != null ? "Riders can navigate" : "Add coordinates below",
        },
        {
          label: "Active orders",
          value: ordersReady ? activeOrders.length : "—",
          detail: "Placed through picked up",
        },
        {
          label: "Delivered value",
          value: ordersReady ? formatPesewas(deliveredValue) : "—",
          detail: `${deliveredOrders.length} fulfilled order${deliveredOrders.length === 1 ? "" : "s"}`,
        },
      ]}
      actions={(
        <Link href="/vendor/menu" className="role-primary-button">
          <Package size={16} aria-hidden="true" /> Manage catalog
        </Link>
      )}
    />
  );

  if (profileQuery.isLoading || ordersQuery.isLoading) {
    return <>{heading}<WorkspaceLoading /></>;
  }

  return (
    <>
      {heading}
      {notice && <div className="success-banner" role="status">{notice}</div>}

      <section className="stat-grid" aria-label="Store statistics">
        <WorkspaceStat
          label="Active orders"
          value={ordersReady ? activeOrders.length : "—"}
          detail="Placed through picked up"
          icon={ClipboardList}
        />
        <WorkspaceStat
          label="Delivered / completed"
          value={ordersReady ? deliveredOrders.length : "—"}
          detail="Successfully fulfilled orders"
          icon={CheckCircle2}
        />
        <WorkspaceStat
          label="Delivered value"
          value={ordersReady ? formatPesewas(deliveredValue) : "—"}
          detail="Delivered and completed order totals"
          icon={WalletCards}
        />
        <WorkspaceStat
          label="Total orders"
          value={ordersReady ? orders.length : "—"}
          detail="All order statuses"
          icon={ReceiptText}
        />
      </section>

      <div className="workspace-grid">
        <div className="stack">
          <VendorRequestInbox />
          <section className="panel" aria-labelledby="active-orders-heading">
            <div className="panel-header">
              <div>
                <h2 id="active-orders-heading">Active order queue</h2>
                <p>Newest first · refreshes every 15 seconds</p>
              </div>
              <span className="status-badge">{ordersReady ? activeOrders.length : "—"}</span>
            </div>

            {ordersQuery.isError ? (
              <div className="panel-body">
                <WorkspaceError message={`Could not load orders. ${errorMessage(ordersQuery.error)}`} />
              </div>
            ) : activeOrders.length === 0 ? (
              <WorkspaceEmpty
                icon={ClipboardList}
                title="No active orders"
                description="New orders will appear here as soon as customers place them."
              />
            ) : (
              <div className="order-list">
                {activeOrders.map((order) => {
                  const transition = NEXT_STATUS[order.status];
                  const TransitionIcon = transition?.icon;
                  const isMutating = updateStatus.isPending && updateStatus.variables?.id === order.id;
                  const canCancel = CANCELLABLE_STATUSES.has(order.status);
                  const itemCount = orderItemCount(order);

                  return (
                    <article key={order.id} className="order-row" aria-label={`Order ${shortOrderId(order.id)}`}>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <WorkspaceStatus status={order.status} />
                          <span className="text-[10px] font-bold text-[color:var(--text-muted)]">
                            #{shortOrderId(order.id)}
                            {order.created_at && ` · ${formatDate(order.created_at)}`}
                          </span>
                        </div>
                        <h3>{orderItemsSummary(order)}</h3>
                        <p>{order.delivery_address}</p>
                        {order.delivery_notes && <p className="mt-1">Note: {order.delivery_notes}</p>}

                        {(transition || canCancel) && (
                          <div className="order-row-actions">
                            {transition && TransitionIcon && (
                              <button
                                type="button"
                                className="role-primary-button"
                                disabled={isMutating}
                                aria-busy={isMutating}
                                aria-label={`${transition.label} for order ${shortOrderId(order.id)}`}
                                onClick={() => updateStatus.mutate({ id: order.id, status: transition.status })}
                              >
                                {isMutating ? (
                                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                                ) : (
                                  <TransitionIcon size={15} aria-hidden="true" />
                                )}
                                {transition.label}
                              </button>
                            )}
                            {canCancel && (
                              <button
                                type="button"
                                className="role-secondary-button"
                                disabled={isMutating}
                                aria-busy={isMutating}
                                aria-label={`Cancel order ${shortOrderId(order.id)}`}
                                onClick={() => updateStatus.mutate({ id: order.id, status: "cancelled" })}
                              >
                                <XCircle size={15} className="text-[color:var(--roadman-red)]" aria-hidden="true" />
                                Cancel order
                              </button>
                            )}
                          </div>
                        )}

                        {updateStatus.isError && updateStatus.variables?.id === order.id && (
                          <WorkspaceError message={errorMessage(updateStatus.error)} />
                        )}
                      </div>

                      <div className="order-row-total">
                        <span className="text-[10px] font-bold text-[color:var(--text-muted)]">Order total</span>
                        <strong>{formatPesewas(order.total_pesewas)}</strong>
                        <p>{itemCount} {itemCount === 1 ? "item" : "items"}</p>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {!ordersQuery.isError && (
            <section className="panel" aria-labelledby="closed-orders-heading">
              <div className="panel-header">
                <div>
                  <h2 id="closed-orders-heading">Recent closed orders</h2>
                  <p>Latest orders no longer in fulfilment</p>
                </div>
              </div>
              {closedOrders.length === 0 ? (
                <WorkspaceEmpty
                  icon={ReceiptText}
                  title="No closed orders yet"
                  description="Delivered, completed and cancelled orders will appear here."
                />
              ) : (
                <div className="order-list">
                  {closedOrders.map((order) => (
                    <article key={order.id} className="order-row" aria-label={`Closed order ${shortOrderId(order.id)}`}>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <WorkspaceStatus status={order.status} />
                          <span className="text-[10px] font-bold text-[color:var(--text-muted)]">#{shortOrderId(order.id)}</span>
                        </div>
                        <h3>{orderItemsSummary(order)}</h3>
                        <p>{order.delivery_address}</p>
                      </div>
                      <div className="order-row-total">
                        <span className="text-[10px] font-bold text-[color:var(--text-muted)]">Order total</span>
                        <strong>{formatPesewas(order.total_pesewas)}</strong>
                        {order.created_at && <p>{formatDate(order.created_at)}</p>}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        <div className="stack">
          <section className="panel" aria-labelledby="pickup-location-heading">
            <div className="panel-header">
              <div>
                <h2 id="pickup-location-heading" className="flex items-center gap-2">
                  <MapPin size={17} className="text-[color:var(--roadman-green)]" aria-hidden="true" />
                  Pickup location
                </h2>
                <p>Rider pickup coordinates and building directions</p>
              </div>
            </div>
            <div className="panel-body">
              {profileQuery.isError ? (
                <WorkspaceError message={`Could not load pickup details. ${errorMessage(profileQuery.error)}`} />
              ) : !profile ? (
                <WorkspaceEmpty
                  icon={MapPin}
                  title="Pickup profile unavailable"
                  description="Your active vendor profile could not be found."
                />
              ) : (
                <form onSubmit={savePickup} className="stack" noValidate>
                  <p className="text-[11px] leading-5 text-[color:var(--text-muted)]">
                    Save keeps every current value. Clear an optional field and save to remove it. Clear both coordinates together to remove the pin.
                  </p>

                  <label className="block">
                    <span className="form-label">Pickup address</span>
                    <input
                      className="auth-input"
                      maxLength={255}
                      value={pickupDraft?.address ?? savedPickup?.address ?? ""}
                      onChange={(event) => updatePickupDraft("address", event.target.value)}
                      placeholder="Street and area"
                    />
                  </label>

                  <div className="rounded-xl border border-[color:var(--border-subtle)] p-4">
                    <div className="flex items-start gap-3">
                      <Navigation size={18} className="mt-0.5 shrink-0 text-[color:var(--roadman-teal)]" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-extrabold">Pickup pin</p>
                        <p className="mt-1 text-[10px] leading-5 text-[color:var(--text-muted)]">
                          Use your device once to fill both coordinates. This does not continuously track your location; review the values before saving.
                        </p>
                        <button
                          type="button"
                          className="role-secondary-button mt-3"
                          disabled={locating || updatePickup.isPending}
                          onClick={capturePickupLocation}
                        >
                          {locating ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <LocateFixed size={15} aria-hidden="true" />}
                          {locating ? "Getting current location…" : "Use current location"}
                        </button>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      <label>
                        <span className="text-[10px] font-bold text-[color:var(--text-secondary)]">Latitude</span>
                        <input
                          type="number"
                          step="any"
                          min="-90"
                          max="90"
                          className="auth-input"
                          value={pickupDraft?.pickup_latitude ?? savedPickup?.pickup_latitude ?? ""}
                          onChange={(event) => updatePickupDraft("pickup_latitude", event.target.value)}
                          placeholder="e.g. 5.6037"
                        />
                      </label>
                      <label>
                        <span className="text-[10px] font-bold text-[color:var(--text-secondary)]">Longitude</span>
                        <input
                          type="number"
                          step="any"
                          min="-180"
                          max="180"
                          className="auth-input"
                          value={pickupDraft?.pickup_longitude ?? savedPickup?.pickup_longitude ?? ""}
                          onChange={(event) => updatePickupDraft("pickup_longitude", event.target.value)}
                          placeholder="e.g. -0.1870"
                        />
                      </label>
                    </div>
                  </div>

                  <label className="block">
                    <span className="form-label">Pickup landmark</span>
                    <input
                      className="auth-input"
                      maxLength={255}
                      value={pickupDraft?.pickup_landmark ?? savedPickup?.pickup_landmark ?? ""}
                      onChange={(event) => updatePickupDraft("pickup_landmark", event.target.value)}
                      placeholder="Nearby public landmark"
                    />
                  </label>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="form-label">Building name</span>
                      <input
                        className="auth-input"
                        maxLength={160}
                        value={pickupDraft?.building_name ?? savedPickup?.building_name ?? ""}
                        onChange={(event) => updatePickupDraft("building_name", event.target.value)}
                        placeholder="Property or shop building"
                      />
                    </label>
                    <label className="block">
                      <span className="form-label">Building reference</span>
                      <input
                        className="auth-input"
                        maxLength={80}
                        value={pickupDraft?.building_reference ?? savedPickup?.building_reference ?? ""}
                        onChange={(event) => updatePickupDraft("building_reference", event.target.value)}
                        placeholder="Gate code or official reference"
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className="form-label">Compound or estate</span>
                    <input
                      className="auth-input"
                      maxLength={160}
                      value={pickupDraft?.compound_name ?? savedPickup?.compound_name ?? ""}
                      onChange={(event) => updatePickupDraft("compound_name", event.target.value)}
                      placeholder="Optional compound name"
                    />
                  </label>
                  <label className="block">
                    <span className="form-label">Pickup instructions</span>
                    <textarea
                      className="auth-input"
                      rows={3}
                      maxLength={1000}
                      value={pickupDraft?.pickup_instructions ?? savedPickup?.pickup_instructions ?? ""}
                      onChange={(event) => updatePickupDraft("pickup_instructions", event.target.value)}
                      placeholder="Entrance, access directions or collection notes"
                    />
                  </label>

                  {(pickupError || updatePickup.isError) && (
                    <WorkspaceError message={pickupError ?? errorMessage(updatePickup.error)} />
                  )}
                  <button
                    type="submit"
                    className="role-primary-button"
                    disabled={!pickupChanged || locating || updatePickup.isPending}
                  >
                    {updatePickup.isPending ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <MapPin size={15} aria-hidden="true" />}
                    {updatePickup.isPending ? "Saving pickup…" : "Save pickup details"}
                  </button>
                </form>
              )}
            </div>
          </section>

          <VerificationPanel description="Upload your business registration, category licence and a premises photo. Admins approve these before your store can be verified." />

          <section className="panel" aria-labelledby="store-profile-heading">
            <div className="panel-header">
              <div>
                <h2 id="store-profile-heading">Store identity</h2>
                <p>Your vendor profile</p>
              </div>
            </div>
            <div className="panel-body">
              {profileQuery.isError ? (
                <WorkspaceError message={`Could not load your store profile. ${errorMessage(profileQuery.error)}`} />
              ) : !profile ? (
                <WorkspaceEmpty
                  icon={Store}
                  title="Store profile unavailable"
                  description="Your active vendor profile could not be found."
                />
              ) : (
                <div className="stack">
                  <div className="flex items-start gap-3">
                    <span className="stat-card-icon !mb-0 shrink-0">
                      <Store size={19} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-extrabold text-[color:var(--text-primary)]">{profile.name}</h3>
                      <p className="mt-1 text-[11px] text-[color:var(--text-muted)]">@{profile.slug}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <span className="status-badge">{vendorCategoryLabel(profile.category)}</span>
                    <WorkspaceStatus status={profile.is_verified ? "verified" : "unverified"} />
                    <WorkspaceStatus status={profile.is_active ? "active" : "inactive"} />
                  </div>

                  <div className="border-t border-[color:var(--border-subtle)] pt-4">
                    <p className="text-[9px] font-black uppercase tracking-[0.1em] text-[color:var(--text-muted)]">About the store</p>
                    <p className="mt-2 text-xs leading-6 text-[color:var(--text-secondary)]">
                      {profile.description || "No store description has been added yet."}
                    </p>
                  </div>

                  <div className="border-t border-[color:var(--border-subtle)] pt-4">
                    <p className="text-[9px] font-black uppercase tracking-[0.1em] text-[color:var(--text-muted)]">Store address</p>
                    <p className="mt-2 text-xs leading-6 text-[color:var(--text-secondary)]">
                      {profile.address || "No store address has been added yet."}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
