"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardList,
  Clock3,
  Loader2,
  LocateFixed,
  MapPin,
  Megaphone,
  Package,
  ReceiptText,
  ShieldCheck,
  Store,
  WalletCards,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { VendorPickupMap } from "@/components/VendorPickupMap";
import { VendorRequestInbox } from "@/components/VendorRequestInbox";
import { VerificationPanel } from "@/components/VerificationPanel";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  WorkspaceEmpty,
  WorkspaceError,
  WorkspaceLoading,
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

type VendorTab = "orders" | "requests" | "setup";
type OrderFilter = "all" | "new" | "preparing" | "ready" | "transit" | "closed";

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

const ORDER_STAGES: { key: OrderFilter; label: string }[] = [
  { key: "all", label: "All active" },
  { key: "new", label: "New" },
  { key: "preparing", label: "In progress" },
  { key: "ready", label: "Ready" },
  { key: "transit", label: "With rider" },
  { key: "closed", label: "Closed" },
];

const ORDER_FLOW_STEPS = ["Placed", "Accepted", "Preparing", "Ready", "With rider"] as const;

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

function matchesOrderFilter(order: VendorOrder, filter: OrderFilter): boolean {
  if (filter === "new") return order.status === "placed" || order.status === "paid";
  if (filter === "preparing") return order.status === "accepted" || order.status === "preparing";
  if (filter === "ready") return order.status === "ready";
  if (filter === "transit") return order.status === "rider_assigned" || order.status === "picked_up";
  return true;
}

function orderFlowIndex(status: VendorOrderStatus): number {
  if (status === "placed" || status === "paid") return 0;
  if (status === "accepted") return 1;
  if (status === "preparing") return 2;
  if (status === "ready") return 3;
  if (status === "rider_assigned" || status === "picked_up") return 4;
  return 3;
}

function orderStageClass(status: VendorOrderStatus): string {
  if (status === "placed" || status === "paid") return "is-new";
  if (status === "accepted" || status === "preparing") return "is-preparing";
  if (status === "ready") return "is-ready";
  if (status === "rider_assigned" || status === "picked_up") return "is-transit";
  return "is-closed";
}

function orderGuidance(status: VendorOrderStatus): string | null {
  if (status === "ready") return "Packed and waiting for rider assignment.";
  if (status === "rider_assigned") return "Rider assigned — hand the order over at pickup.";
  if (status === "picked_up") return "Picked up — the rider is on the way to the customer.";
  return null;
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
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: VendorTab = tabParam === "requests" || tabParam === "setup" ? tabParam : "orders";
  const setTab = (tab: VendorTab) => {
    const params = new URLSearchParams(searchParams.toString());
    if (tab === "orders") params.delete("tab");
    else params.set("tab", tab);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const [notice, setNotice] = useState<string | null>(null);
  const [pickupDraft, setPickupDraft] = useState<PickupDraft | null>(null);
  const [pickupError, setPickupError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [orderFilter, setOrderFilter] = useState<OrderFilter>("all");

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

  const requestsQuery = useQuery({
    queryKey: ["vendor-requests"],
    queryFn: async () => {
      const { data } = await api.get<{ id: string }[]>("/vendor/requests");
      return data;
    },
    staleTime: 10_000,
    refetchInterval: 10_000,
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
  const actionableOrders = activeOrders.filter((order) => Boolean(NEXT_STATUS[order.status]));
  const newOrderCount = activeOrders.filter((order) => order.status === "placed" || order.status === "paid").length;
  const openRequests = requestsQuery.data?.length ?? null;
  const pickupReady = profile?.pickup_latitude != null && profile?.pickup_longitude != null;
  const setupIssueCount =
    (profile && !profile.is_verified ? 1 : 0) + (profile && !pickupReady ? 1 : 0);
  const stageCounts: Record<OrderFilter, number> = {
    all: activeOrders.length,
    new: activeOrders.filter((order) => matchesOrderFilter(order, "new")).length,
    preparing: activeOrders.filter((order) => matchesOrderFilter(order, "preparing")).length,
    ready: activeOrders.filter((order) => matchesOrderFilter(order, "ready")).length,
    transit: activeOrders.filter((order) => matchesOrderFilter(order, "transit")).length,
    closed: closedOrders.length,
  };
  const filteredActiveOrders =
    orderFilter === "all"
      ? activeOrders
      : activeOrders.filter((order) => matchesOrderFilter(order, orderFilter));
  const isLoading = profileQuery.isLoading || ordersQuery.isLoading;

  const draftLatitudeRaw = pickupDraft?.pickup_latitude ?? savedPickup?.pickup_latitude ?? "";
  const draftLongitudeRaw = pickupDraft?.pickup_longitude ?? savedPickup?.pickup_longitude ?? "";
  const previewLatitude = Number(draftLatitudeRaw);
  const previewLongitude = Number(draftLongitudeRaw);
  const previewPoint =
    draftLatitudeRaw.trim() !== "" &&
    draftLongitudeRaw.trim() !== "" &&
    Number.isFinite(previewLatitude) &&
    Number.isFinite(previewLongitude) &&
    Math.abs(previewLatitude) <= 90 &&
    Math.abs(previewLongitude) <= 180 &&
    !(previewLatitude === 0 && previewLongitude === 0)
      ? { latitude: previewLatitude, longitude: previewLongitude }
      : null;

  const header = (
    <VendorCommandHeader
      profile={profile}
      loading={isLoading}
      activeCount={ordersReady ? activeOrders.length : null}
      actionableCount={ordersReady ? actionableOrders.length : null}
      newCount={newOrderCount}
      requestCount={openRequests}
      deliveredValue={deliveredValue}
      deliveredCount={deliveredOrders.length}
      pickupReady={pickupReady}
      setupIssueCount={setupIssueCount}
      onSetup={() => setTab("setup")}
    />
  );

  if (isLoading) {
    return <>{header}<WorkspaceLoading /></>;
  }

  return (
    <>
      {header}
      {notice && <div className="success-banner" role="status">{notice}</div>}

      <div className="vendor-tabs" role="tablist" aria-label="Vendor workspace sections">
        <button
          type="button"
          role="tab"
          id="vendor-tab-orders"
          aria-selected={activeTab === "orders"}
          aria-controls="vendor-panel"
          className={`vendor-tab${activeTab === "orders" ? " is-active" : ""}`}
          onClick={() => setTab("orders")}
        >
          <span className="vendor-tab-icon" aria-hidden="true"><ClipboardList size={17} /></span>
          <span className="vendor-tab-copy"><strong>Order pipeline</strong><small>Live kitchen queue</small></span>
          {ordersReady && activeOrders.length > 0 ? <span className="vendor-tab-badge">{activeOrders.length}</span> : null}
        </button>
        <button
          type="button"
          role="tab"
          id="vendor-tab-requests"
          aria-selected={activeTab === "requests"}
          aria-controls="vendor-panel"
          className={`vendor-tab${activeTab === "requests" ? " is-active" : ""}`}
          onClick={() => setTab("requests")}
        >
          <span className="vendor-tab-icon" aria-hidden="true"><Megaphone size={17} /></span>
          <span className="vendor-tab-copy"><strong>Request desk</strong><small>Quote category requests</small></span>
          {openRequests !== null && openRequests > 0 ? <span className="vendor-tab-badge">{openRequests}</span> : null}
        </button>
        <button
          type="button"
          role="tab"
          id="vendor-tab-setup"
          aria-selected={activeTab === "setup"}
          aria-controls="vendor-panel"
          className={`vendor-tab${activeTab === "setup" ? " is-active" : ""}`}
          onClick={() => setTab("setup")}
        >
          <span className="vendor-tab-icon" aria-hidden="true"><Store size={17} /></span>
          <span className="vendor-tab-copy"><strong>Store setup</strong><small>Pickup, identity &amp; documents</small></span>
          {profile ? (
            setupIssueCount > 0
              ? <span className="vendor-tab-badge is-warn">{setupIssueCount}</span>
              : <span className="vendor-tab-badge">Ready</span>
          ) : null}
        </button>
      </div>

      <div
        id="vendor-panel"
        role="tabpanel"
        aria-labelledby={
          activeTab === "orders"
            ? "vendor-tab-orders"
            : activeTab === "requests"
              ? "vendor-tab-requests"
              : "vendor-tab-setup"
        }
      >
        {activeTab === "orders" && (
          <section className="panel vendor-pipeline" aria-labelledby="active-orders-heading">
            <div className="panel-header">
              <div>
                <h2 id="active-orders-heading">Order pipeline</h2>
                <p>Newest first · refreshes every 15 seconds. Advance each ticket as it moves through your kitchen.</p>
              </div>
              <span className={`vendor-live-pill${ordersQuery.isFetching ? " is-syncing" : ""}`}>
                <span className="tracking-live-dot" aria-hidden="true" /> Live queue
              </span>
            </div>

            <div className="vendor-stage-rail" role="group" aria-label="Filter orders by stage">
              {ORDER_STAGES.map((stage) => {
                const active = orderFilter === stage.key;
                return (
                  <button
                    key={stage.key}
                    type="button"
                    className={`vendor-stage stage-${stage.key}${active ? " is-active" : ""}`}
                    aria-pressed={active}
                    onClick={() => setOrderFilter(stage.key)}
                  >
                    <span className="vendor-stage-dot" aria-hidden="true" />
                    <span className="vendor-stage-label">{stage.label}</span>
                    <span className="vendor-stage-count">{stageCounts[stage.key]}</span>
                  </button>
                );
              })}
            </div>

            {ordersQuery.isError ? (
              <div className="panel-body">
                <WorkspaceError message={`Could not load orders. ${errorMessage(ordersQuery.error)}`} />
              </div>
            ) : orderFilter === "closed" ? (
              closedOrders.length === 0 ? (
                <WorkspaceEmpty
                  icon={ReceiptText}
                  title="No closed orders yet"
                  description="Delivered, completed and cancelled orders will appear here."
                />
              ) : (
                <div className="vendor-ticket-list">
                  {closedOrders.map((order) => (
                    <VendorClosedTicket key={order.id} order={order} />
                  ))}
                </div>
              )
            ) : filteredActiveOrders.length === 0 ? (
              <WorkspaceEmpty
                icon={ClipboardList}
                title={activeOrders.length === 0 ? "No active orders" : "Nothing in this stage"}
                description={
                  activeOrders.length === 0
                    ? "New orders will appear here as soon as customers place them."
                    : "Pick another stage above to see the rest of your live queue."
                }
              />
            ) : (
              <div className="vendor-ticket-list">
                {filteredActiveOrders.map((order) => (
                  <VendorOrderTicket
                    key={order.id}
                    order={order}
                    pending={updateStatus.isPending && updateStatus.variables?.id === order.id}
                    error={
                      updateStatus.isError && updateStatus.variables?.id === order.id
                        ? errorMessage(updateStatus.error)
                        : null
                    }
                    onTransition={(status) => updateStatus.mutate({ id: order.id, status })}
                  />
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === "requests" && <VendorRequestInbox />}

        {activeTab === "setup" && (
          <div className="stack">
            <section className="vendor-readiness" aria-label="Store readiness">
              <VendorReadinessItem
                icon={ShieldCheck}
                label="Store verification"
                value={profile?.is_verified ? "Approved" : "Pending review"}
                detail={profile?.is_verified ? "Customers can trust your storefront" : "Upload business documents below"}
                state={profile?.is_verified ? "is-good" : "is-warn"}
              />
              <VendorReadinessItem
                icon={MapPin}
                label="Pickup pin"
                value={pickupReady ? "Ready for riders" : "Missing coordinates"}
                detail={pickupReady ? "Riders can navigate straight to you" : "Add coordinates or use your current location"}
                state={pickupReady ? "is-good" : "is-warn"}
              />
              <VendorReadinessItem
                icon={Store}
                label="Storefront status"
                value={profile?.is_active ? "Active" : "Inactive"}
                detail={profile?.is_active ? "Visible in the marketplace" : "Contact support to reactivate your store"}
                state={profile?.is_active ? "is-good" : "is-muted"}
              />
            </section>

            <div className="vendor-setup-grid">
              <section className="panel vendor-pickup-panel" aria-labelledby="pickup-location-heading">
                <div className="panel-header">
                  <div>
                    <h2 id="pickup-location-heading">
                      <MapPin size={17} aria-hidden="true" />
                      Pickup location
                    </h2>
                    <p>Rider pickup coordinates and building directions</p>
                  </div>
                  {profile && (
                    <span className={`vendor-mini-status${pickupReady ? " is-good" : " is-warn"}`}>
                      {pickupReady ? "Pin ready" : "Pin needed"}
                    </span>
                  )}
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

                      <section className="vendor-form-section" aria-label="Pickup address">
                        <div className="vendor-form-section-head">
                          <strong>Pickup address</strong>
                          <small>Shown to riders once they are assigned to your order.</small>
                        </div>
                        <label className="block">
                          <span className="form-label">Street and area</span>
                          <input
                            className="auth-input"
                            maxLength={255}
                            value={pickupDraft?.address ?? savedPickup?.address ?? ""}
                            onChange={(event) => updatePickupDraft("address", event.target.value)}
                            placeholder="Street and area"
                          />
                        </label>
                      </section>

                      <section className="vendor-form-section" aria-label="Pickup pin">
                        <div className="vendor-form-section-head">
                          <strong>Pickup pin</strong>
                          <small>
                            Use your device once to fill both coordinates. This does not continuously track your location; review the values before saving.
                          </small>
                        </div>
                        <VendorPickupMap point={previewPoint} />
                        <div className="vendor-pin-controls">
                          <button
                            type="button"
                            className="role-secondary-button"
                            disabled={locating || updatePickup.isPending}
                            onClick={capturePickupLocation}
                          >
                            {locating ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <LocateFixed size={15} aria-hidden="true" />}
                            {locating ? "Getting current location…" : "Use current location"}
                          </button>
                          <div className="grid grid-cols-2 gap-3">
                            <label>
                              <span className="vendor-form-label">Latitude</span>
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
                              <span className="vendor-form-label">Longitude</span>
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
                      </section>

                      <section className="vendor-form-section" aria-label="Building directions">
                        <div className="vendor-form-section-head">
                          <strong>Building directions</strong>
                          <small>Help riders find the exact entrance, gate or landmark.</small>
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
                      </section>

                      <section className="vendor-form-section" aria-label="Pickup instructions">
                        <div className="vendor-form-section-head">
                          <strong>Pickup instructions</strong>
                          <small>Entrance, access directions or collection notes for riders.</small>
                        </div>
                        <label className="block">
                          <span className="form-label">Instructions</span>
                          <textarea
                            className="auth-input"
                            rows={3}
                            maxLength={1000}
                            value={pickupDraft?.pickup_instructions ?? savedPickup?.pickup_instructions ?? ""}
                            onChange={(event) => updatePickupDraft("pickup_instructions", event.target.value)}
                            placeholder="Entrance, access directions or collection notes"
                          />
                        </label>
                      </section>

                      {(pickupError || updatePickup.isError) && (
                        <WorkspaceError message={pickupError ?? errorMessage(updatePickup.error)} />
                      )}
                      <div className="vendor-pickup-save">
                        <button
                          type="submit"
                          className="role-primary-button"
                          disabled={!pickupChanged || locating || updatePickup.isPending}
                        >
                          {updatePickup.isPending ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <MapPin size={15} aria-hidden="true" />}
                          {updatePickup.isPending ? "Saving pickup…" : "Save pickup details"}
                        </button>
                        <span className="vendor-pickup-save-state">
                          {pickupChanged ? "Unsaved pickup changes" : "All pickup details are saved"}
                        </span>
                      </div>
                    </form>
                  )}
                </div>
              </section>

              <div className="stack">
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
                        <div className="vendor-identity-head">
                          <span className="vendor-identity-mark" aria-hidden="true">
                            {profile.name.trim().charAt(0).toUpperCase() || "S"}
                          </span>
                          <div className="min-w-0">
                            <h3>{profile.name}</h3>
                            <p>@{profile.slug}</p>
                          </div>
                        </div>

                        <div className="vendor-identity-tags">
                          <span className="status-badge">{vendorCategoryLabel(profile.category)}</span>
                          <WorkspaceStatus status={profile.is_verified ? "verified" : "unverified"} />
                          <WorkspaceStatus status={profile.is_active ? "active" : "inactive"} />
                        </div>

                        <div className="vendor-identity-section">
                          <span className="vendor-ticket-section-label">About the store</span>
                          <p>{profile.description || "No store description has been added yet."}</p>
                        </div>

                        <div className="vendor-identity-section">
                          <span className="vendor-ticket-section-label">Store address</span>
                          <p>{profile.address || "No store address has been added yet."}</p>
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                <VerificationPanel description="Upload your business registration, category licence and a premises photo. Admins approve these before your store can be verified." />
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function VendorCommandHeader({
  profile,
  loading,
  activeCount,
  actionableCount,
  newCount,
  requestCount,
  deliveredValue,
  deliveredCount,
  pickupReady,
  setupIssueCount,
  onSetup,
}: {
  profile: VendorProfile | undefined;
  loading: boolean;
  activeCount: number | null;
  actionableCount: number | null;
  newCount: number;
  requestCount: number | null;
  deliveredValue: number;
  deliveredCount: number;
  pickupReady: boolean;
  setupIssueCount: number;
  onSetup: () => void;
}) {
  const show = (value: number | null) => (value === null ? "—" : value);
  return (
    <section className="vendor-command" aria-label={profile?.name ? `${profile.name} overview` : "Vendor overview"}>
      <span className="vendor-command-orbit" aria-hidden="true" />
      <div className="vendor-command-copy">
        <div className="vendor-command-eyebrow">
          <span className="vendor-command-icon" aria-hidden="true"><Store size={16} /></span>
          Vendor workspace{profile ? ` · ${vendorCategoryLabel(profile.category)}` : ""}
        </div>
        <h1>{profile?.name ?? "Store overview"}</h1>
        <p>
          Run your storefront from one command centre: triage live orders, send category quotes and keep pickup details rider-ready.
        </p>
        <div className="vendor-command-status">
          {loading ? (
            <span className="vendor-chip">Loading store…</span>
          ) : (
            <>
              <span className={`vendor-chip ${profile?.is_verified ? "is-good" : "is-warn"}`}>
                {profile?.is_verified ? <ShieldCheck size={13} aria-hidden="true" /> : <Clock3 size={13} aria-hidden="true" />}
                {profile?.is_verified ? "Verified store" : "Verification pending"}
              </span>
              <span className={`vendor-chip ${profile?.is_active ? "is-good" : "is-muted"}`}>
                <span className="vendor-chip-dot" aria-hidden="true" />
                {profile?.is_active ? "Accepting orders" : "Store inactive"}
              </span>
              <span className={`vendor-chip ${pickupReady ? "is-good" : "is-warn"}`}>
                <MapPin size={13} aria-hidden="true" />
                {pickupReady ? "Pickup pin ready" : "Pickup pin missing"}
              </span>
            </>
          )}
        </div>
        <div className="vendor-command-actions">
          <Link href="/vendor/menu" className="role-primary-button">
            <Package size={16} aria-hidden="true" /> Manage catalog
          </Link>
          <button type="button" className="role-secondary-button" onClick={onSetup}>
            <Store size={16} aria-hidden="true" /> {setupIssueCount > 0 ? "Finish store setup" : "Store setup"}
          </button>
        </div>
      </div>
      <dl className="vendor-pulse">
        <div className={actionableCount ? "is-alert" : ""}>
          <dt><span className="vendor-pulse-icon" aria-hidden="true"><ClipboardList size={14} /></span> Needs action</dt>
          <dd>{show(actionableCount)}</dd>
          <small>{actionableCount === null ? "Loading orders" : actionableCount > 0 ? `${newCount} new to accept` : "Kitchen is caught up"}</small>
        </div>
        <div>
          <dt><span className="vendor-pulse-icon" aria-hidden="true"><Package size={14} /></span> Active orders</dt>
          <dd>{show(activeCount)}</dd>
          <small>{activeCount ? "Placed through picked up" : "No live orders"}</small>
        </div>
        <div className={requestCount ? "is-alert" : ""}>
          <dt><span className="vendor-pulse-icon" aria-hidden="true"><Megaphone size={14} /></span> Open requests</dt>
          <dd>{show(requestCount)}</dd>
          <small>{requestCount === null ? "Loading requests" : requestCount > 0 ? "Awaiting your quote" : "No category requests"}</small>
        </div>
        <div>
          <dt><span className="vendor-pulse-icon" aria-hidden="true"><WalletCards size={14} /></span> Delivered value</dt>
          <dd>{loading ? "—" : formatPesewas(deliveredValue)}</dd>
          <small>
            {loading
              ? "Loading orders"
              : `${deliveredCount} fulfilled order${deliveredCount === 1 ? "" : "s"}`}
          </small>
        </div>
      </dl>
    </section>
  );
}

function VendorReadinessItem({
  icon: Icon,
  label,
  value,
  detail,
  state,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
  state: "is-good" | "is-warn" | "is-muted";
}) {
  return (
    <article className={`vendor-readiness-item ${state}`}>
      <span className="vendor-readiness-icon" aria-hidden="true"><Icon size={17} /></span>
      <div className="min-w-0">
        <strong>{label}</strong>
        <span className="vendor-readiness-value">{value}</span>
        <small>{detail}</small>
      </div>
    </article>
  );
}

function VendorOrderTicket({
  order,
  pending,
  error,
  onTransition,
}: {
  order: VendorOrder;
  pending: boolean;
  error: string | null;
  onTransition: (status: VendorOrderStatus) => void;
}) {
  const transition = NEXT_STATUS[order.status];
  const TransitionIcon = transition?.icon;
  const canCancel = CANCELLABLE_STATUSES.has(order.status);
  const itemCount = orderItemCount(order);
  const flowIndex = orderFlowIndex(order.status);
  const guidance = orderGuidance(order.status);
  return (
    <article
      className={`vendor-ticket ${orderStageClass(order.status)}${pending ? " is-busy" : ""}`}
      aria-label={`Order ${shortOrderId(order.id)}`}
      aria-busy={pending}
    >
      <header className="vendor-ticket-head">
        <div className="vendor-ticket-id">
          <span className="vendor-ticket-number">#{shortOrderId(order.id)}</span>
          <WorkspaceStatus status={order.status} />
          {order.created_at && (
            <span className="vendor-ticket-time">
              <Clock3 size={12} aria-hidden="true" /> {formatDate(order.created_at)}
            </span>
          )}
        </div>
        <div className="vendor-ticket-total">
          <span>{itemCount} {itemCount === 1 ? "item" : "items"}</span>
          <strong>{formatPesewas(order.total_pesewas)}</strong>
        </div>
      </header>

      <ol className="vendor-flow" aria-label="Order progress">
        {ORDER_FLOW_STEPS.map((step, index) => (
          <li
            key={step}
            className={index < flowIndex ? "is-done" : index === flowIndex ? "is-current" : ""}
            aria-current={index === flowIndex ? "step" : undefined}
          >
            <span className="vendor-flow-dot" aria-hidden="true" />
            <span className="vendor-flow-label">{step}</span>
          </li>
        ))}
      </ol>

      <div className="vendor-ticket-body">
        <section className="vendor-ticket-items" aria-label="Order items">
          <span className="vendor-ticket-section-label">Packing list</span>
          {order.items.length === 0 ? (
            <p className="vendor-ticket-empty-items">No items listed</p>
          ) : (
            <ul>
              {order.items.map((item) => (
                <li key={item.product_id}>
                  <span className="vendor-item-qty">{item.quantity}×</span>
                  <span className="vendor-item-name">{item.product_name}</span>
                  <span className="vendor-item-price">{formatPesewas(item.line_total_pesewas)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="vendor-ticket-delivery" aria-label="Delivery details">
          <span className="vendor-ticket-section-label">Deliver to</span>
          <p className="vendor-ticket-address">
            <MapPin size={14} aria-hidden="true" /> <span>{order.delivery_address}</span>
          </p>
          {order.delivery_notes && (
            <p className="vendor-ticket-note">
              <strong>Customer note</strong>
              {order.delivery_notes}
            </p>
          )}
          <dl className="vendor-ticket-money">
            <div><dt>Subtotal</dt><dd>{formatPesewas(order.subtotal_pesewas)}</dd></div>
            <div><dt>Delivery fee</dt><dd>{formatPesewas(order.delivery_fee_pesewas)}</dd></div>
            <div><dt>Service fee</dt><dd>{formatPesewas(order.service_fee_pesewas)}</dd></div>
          </dl>
        </section>
      </div>

      {(transition || canCancel || guidance) && (
        <footer className="vendor-ticket-foot">
          {guidance ? (
            <p className="vendor-ticket-guidance"><Clock3 size={13} aria-hidden="true" /> {guidance}</p>
          ) : <span />}
          <div className="vendor-ticket-actions">
            {canCancel && (
              <button
                type="button"
                className="role-secondary-button"
                disabled={pending}
                aria-busy={pending}
                aria-label={`Cancel order ${shortOrderId(order.id)}`}
                onClick={() => onTransition("cancelled")}
              >
                <XCircle size={15} className="text-[color:var(--roadman-red)]" aria-hidden="true" />
                Cancel order
              </button>
            )}
            {transition && TransitionIcon && (
              <button
                type="button"
                className="role-primary-button"
                disabled={pending}
                aria-busy={pending}
                aria-label={`${transition.label} for order ${shortOrderId(order.id)}`}
                onClick={() => onTransition(transition.status)}
              >
                {pending ? (
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                ) : (
                  <TransitionIcon size={15} aria-hidden="true" />
                )}
                {transition.label}
              </button>
            )}
          </div>
        </footer>
      )}

      {error && <WorkspaceError message={error} />}
    </article>
  );
}

function VendorClosedTicket({ order }: { order: VendorOrder }) {
  return (
    <article className="vendor-ticket is-closed" aria-label={`Closed order ${shortOrderId(order.id)}`}>
      <header className="vendor-ticket-head">
        <div className="vendor-ticket-id">
          <span className="vendor-ticket-number">#{shortOrderId(order.id)}</span>
          <WorkspaceStatus status={order.status} />
          {order.created_at && (
            <span className="vendor-ticket-time">
              <Clock3 size={12} aria-hidden="true" /> {formatDate(order.created_at)}
            </span>
          )}
        </div>
        <div className="vendor-ticket-total">
          <span>{orderItemCount(order)} {orderItemCount(order) === 1 ? "item" : "items"}</span>
          <strong>{formatPesewas(order.total_pesewas)}</strong>
        </div>
      </header>
      <div className="vendor-ticket-closed-body">
        <p><strong>{orderItemsSummary(order)}</strong></p>
        <p className="vendor-ticket-address">
          <MapPin size={14} aria-hidden="true" /> <span>{order.delivery_address}</span>
        </p>
      </div>
    </article>
  );
}
