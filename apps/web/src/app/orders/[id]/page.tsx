"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  MapPin,
  Navigation,
  Package,
  UserRound,
} from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { RoleGuard } from "@/components/RoleGuard";
import { WorkspaceEmpty, WorkspaceLoading, WorkspaceStatus } from "@/components/WorkspaceUi";
import { api } from "@/lib/api";
import {
  DELIVERY_MODES,
  type DeliveryMode,
  type DeliveryPinOut,
  type DeliveryPriority,
  type DeliveryTracking,
  type DispatchStatus,
} from "@/lib/delivery";
import { errorMessage, formatDate, formatPesewas } from "@/lib/workspace";

type OrderItem = {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price_pesewas: number;
  line_total_pesewas: number;
};

type Order = {
  id: string;
  status: string;
  subtotal_pesewas: number;
  delivery_fee_pesewas: number;
  service_fee_pesewas: number;
  total_pesewas: number;
  delivery_address: string;
  delivery_notes: string | null;
  delivery_mode: DeliveryMode | null;
  delivery_priority: DeliveryPriority | null;
  dispatch_status: DispatchStatus;
  estimated_delivery_minutes: number | null;
  pickup_address: string | null;
  pickup_landmark: string | null;
  building_name: string | null;
  building_reference: string | null;
  compound_name: string | null;
  unit_number: string | null;
  floor: string | null;
  entrance: string | null;
  destination_landmark: string | null;
  items: OrderItem[];
  created_at: string | null;
};

const STATUS_STEPS = [
  { key: "placed", label: "Order placed" },
  { key: "accepted", label: "Vendor accepted" },
  { key: "preparing", label: "Vendor is preparing your order" },
  { key: "ready", label: "Ready for pickup" },
  { key: "rider_assigned", label: "Partner assigned" },
  { key: "picked_up", label: "On the way" },
  { key: "delivered", label: "Delivered" },
];

const DISPATCH_COPY: Record<DispatchStatus, string> = {
  not_started: "Partner matching starts when the vendor marks this order ready for pickup.",
  searching: "RoadMan is looking for an eligible partner near the pickup location.",
  offered: "A nearby partner is reviewing the delivery offer.",
  assigned: "A partner has accepted and is responsible for this delivery.",
  expired: "No partner accepted within the dispatch window. RoadMan operations can review this order.",
  cancelled: "Delivery dispatch was cancelled with the order.",
};

export default function OrderDetailPage() {
  return (
    <RoleGuard role="customer">
      <CustomerShell>
        <OrderDetailContent />
      </CustomerShell>
    </RoleGuard>
  );
}

function OrderDetailContent() {
  const params = useParams();
  const queryClient = useQueryClient();
  const orderId = params.id as string;
  const { data: order, isLoading, isError, error } = useQuery({
    queryKey: ["order", orderId],
    queryFn: async () => {
      const { data } = await api.get<Order>(`/orders/${orderId}`);
      return data;
    },
    refetchInterval: 15_000,
  });
  const trackingQuery = useQuery({
    queryKey: ["delivery-tracking", orderId],
    queryFn: async () => {
      const { data } = await api.get<DeliveryTracking>(`/delivery/orders/${orderId}/tracking`);
      return data;
    },
    enabled: Boolean(order),
    refetchInterval: order ? 10_000 : false,
  });
  const cancelOrder = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<Order>(`/orders/${orderId}/cancel`);
      return data;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["order", orderId], updated);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["delivery-tracking", orderId] });
    },
  });

  const cancel = () => {
    if (window.confirm("Cancel this order? Reserved stock will be released and partner dispatch will stop.")) {
      cancelOrder.mutate();
    }
  };

  return (
    <section className="customer-page max-w-3xl mx-auto">
      <Link href="/orders" className="home-text-link mb-6"><ArrowLeft size={15} /> All orders</Link>

      {isLoading ? (
        <div className="panel"><WorkspaceLoading /></div>
      ) : isError || !order ? (
        <div className="panel">
          <WorkspaceEmpty icon={Package} title="Order not found" description={errorMessage(error)} />
          <div className="text-center pb-7"><Link href="/orders" className="roadman-btn-primary px-6 py-3 text-sm">Back to orders</Link></div>
        </div>
      ) : (
        <OrderDetails
          order={order}
          tracking={trackingQuery.data}
          trackingError={trackingQuery.isError ? errorMessage(trackingQuery.error) : null}
          canCancel={["placed", "accepted", "preparing", "ready"].includes(order.status)}
          cancelling={cancelOrder.isPending}
          cancelError={cancelOrder.isError ? errorMessage(cancelOrder.error) : null}
          onCancel={cancel}
        />
      )}
    </section>
  );
}

function OrderDetails({
  order,
  tracking,
  trackingError,
  canCancel,
  cancelling,
  cancelError,
  onCancel,
}: {
  order: Order;
  tracking?: DeliveryTracking;
  trackingError: string | null;
  canCancel: boolean;
  cancelling: boolean;
  cancelError: string | null;
  onCancel: () => void;
}) {
  const timelineStatus = order.status === "paid" ? "placed" : order.status === "completed" ? "delivered" : order.status;
  const currentStepIndex = STATUS_STEPS.findIndex((step) => step.key === timelineStatus);
  const isCancelled = order.status === "cancelled";
  const isDelivered = order.status === "delivered" || order.status === "completed";
  const pinActive = order.status === "rider_assigned" || order.status === "picked_up";
  const dispatchStatus = tracking?.dispatch_status ?? order.dispatch_status;
  const deliveryMode = tracking?.delivery_mode ?? order.delivery_mode;
  const deliveryPriority = tracking?.delivery_priority ?? order.delivery_priority;
  const eta = tracking?.estimated_delivery_minutes ?? order.estimated_delivery_minutes;
  const title = isCancelled
    ? "Order cancelled"
    : isDelivered
      ? "Delivered"
      : order.status === "rider_assigned"
        ? "Your partner is assigned"
        : order.status === "picked_up"
          ? "Your order is on the way"
          : order.status === "placed"
            ? "Order placed"
            : "Order confirmed";
  const destinationDetails = [
    ["Building", order.building_name],
    ["Building reference", order.building_reference],
    ["Compound or estate", order.compound_name],
    ["Unit or room", order.unit_number],
    ["Floor", order.floor],
    ["Entrance", order.entrance],
    ["Landmark", order.destination_landmark],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));

  return (
    <div className="stack">
      <div className="roadman-card p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <span className="w-12 h-12 rounded-none bg-[color:var(--bg-soft)] grid place-items-center text-[color:var(--roadman-green)]"><CheckCircle2 size={25} /></span>
          <WorkspaceStatus status={order.status} />
          <WorkspaceStatus status={dispatchStatus} />
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
        <p className="text-sm text-[color:var(--text-muted)] mt-2">Order #{order.id.slice(0, 8).toUpperCase()} · Status updates refresh automatically.</p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-6">
          <div className="rounded-none bg-[color:var(--bg-soft)] p-4"><p className="text-[10px] font-black uppercase tracking-[0.1em] text-[color:var(--text-muted)]">Delivery mode</p><p className="text-sm font-extrabold mt-1">{deliveryMode ? DELIVERY_MODES[deliveryMode].label : "Not selected"}</p></div>
          <div className="rounded-none bg-[color:var(--bg-soft)] p-4"><p className="text-[10px] font-black uppercase tracking-[0.1em] text-[color:var(--text-muted)]">Priority</p><p className="text-sm font-extrabold mt-1 capitalize">{deliveryPriority?.replaceAll("_", " ") ?? "Standard"}</p></div>
          <div className="rounded-none bg-[color:var(--bg-soft)] p-4"><p className="text-[10px] font-black uppercase tracking-[0.1em] text-[color:var(--text-muted)]">Estimated delivery</p><p className="text-sm font-extrabold mt-1">{eta !== null ? `${eta} min` : "Awaiting update"}</p></div>
        </div>

        <div className="mt-5 rounded-none border border-[color:var(--border-subtle)] p-4 flex items-start gap-3">
          <Navigation size={19} className="text-[color:var(--roadman-green)] shrink-0 mt-0.5" />
          <div><p className="text-xs font-extrabold">Delivery dispatch</p><p className="text-xs leading-5 text-[color:var(--text-secondary)] mt-1">{DISPATCH_COPY[dispatchStatus]}</p></div>
        </div>
        {trackingError && <div className="error-banner mt-4" role="alert">Live delivery details are temporarily unavailable. {trackingError}</div>}

        {tracking?.partner_name && (
          <div className="mt-4 rounded-none bg-[color:var(--bg-soft)] p-4 flex items-center gap-3">
            <span className="w-10 h-10 rounded-none bg-white grid place-items-center text-[color:var(--roadman-green)] shrink-0"><UserRound size={20} /></span>
            <div><p className="text-xs text-[color:var(--text-muted)]">Assigned partner</p><p className="text-sm font-extrabold">{tracking.partner_name}{tracking.partner_mode ? ` · ${DELIVERY_MODES[tracking.partner_mode].label}` : ""}</p>{tracking.partner_location_updated_at && <p className="text-[11px] text-[color:var(--text-muted)] mt-1">Location updated {formatDate(tracking.partner_location_updated_at)}</p>}</div>
          </div>
        )}

        {isCancelled ? (
          <div className="error-banner mt-6">This order was cancelled. No further delivery steps will be shown.</div>
        ) : (
          <div className="mt-8">
            <h2 className="text-[10px] font-black uppercase tracking-[0.12em] text-[color:var(--text-secondary)] mb-5">Delivery progress</h2>
            <div className="flex flex-col gap-4">
              {STATUS_STEPS.map((step, index) => {
                const isComplete = index <= currentStepIndex;
                const isCurrent = index === currentStepIndex;
                return (
                  <div key={step.key} className="flex items-center gap-4">
                    <span className={`w-8 h-8 rounded-full grid place-items-center shrink-0 ${isComplete ? "bg-[color:var(--roadman-green)] text-white" : "bg-[color:var(--bg-soft)] text-[color:var(--text-muted)]"}`}>
                      {isComplete ? <CheckCircle2 size={17} /> : <Clock size={15} />}
                    </span>
                    <span className={`text-sm ${isCurrent ? "font-extrabold" : isComplete ? "font-semibold" : "text-[color:var(--text-muted)]"}`}>{step.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {cancelError && <div className="error-banner mt-5" role="alert">{cancelError}</div>}
        {canCancel && <button type="button" className="role-secondary-button mt-6" disabled={cancelling} onClick={onCancel}>{cancelling ? <><Loader2 size={15} className="animate-spin" /> Cancelling…</> : "Cancel order"}</button>}
      </div>

      {pinActive && <DeliveryPinPanel orderId={order.id} />}
      {isDelivered && <DeliveryProofPanel orderId={order.id} deliveredAt={tracking?.delivered_at ?? null} />}

      <div className="roadman-card p-6 sm:p-8">
        <h2 className="text-lg font-extrabold mb-5 flex items-center gap-2"><Package size={20} className="text-[color:var(--roadman-green)]" /> Order items</h2>
        <ul className="flex flex-col gap-4">
          {order.items.map((item) => (
            <li key={item.product_id} className="flex justify-between gap-4 text-sm">
              <span>{item.product_name} <span className="text-[color:var(--text-muted)]">× {item.quantity}</span></span>
              <span className="font-bold shrink-0">{formatPesewas(item.line_total_pesewas)}</span>
            </li>
          ))}
        </ul>
        <div className="border-t border-[color:var(--border-subtle)] mt-5 pt-4 flex flex-col gap-3 text-sm">
          <div className="flex justify-between text-[color:var(--text-secondary)]"><span>Subtotal</span><span>{formatPesewas(order.subtotal_pesewas)}</span></div>
          <div className="flex justify-between text-[color:var(--text-secondary)]"><span>Delivery</span><span>{formatPesewas(order.delivery_fee_pesewas)}</span></div>
          <div className="flex justify-between text-[color:var(--text-secondary)]"><span>Service fee</span><span>{formatPesewas(order.service_fee_pesewas)}</span></div>
          <div className="flex justify-between font-extrabold text-base pt-3 border-t border-[color:var(--border-subtle)]"><span>Total</span><span className="text-[color:var(--roadman-green)]">{formatPesewas(order.total_pesewas)}</span></div>
        </div>
      </div>

      <div className="roadman-card p-6">
        <h2 className="text-[10px] font-black uppercase tracking-[0.12em] text-[color:var(--text-secondary)] mb-3 flex items-center gap-2"><MapPin size={16} className="text-[color:var(--roadman-green)]" /> Delivery destination</h2>
        <p className="text-sm">{order.delivery_address}</p>
        {destinationDetails.length > 0 && <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2 mt-4">{destinationDetails.map(([label, value]) => <div key={label} className="text-xs"><dt className="text-[color:var(--text-muted)]">{label}</dt><dd className="font-bold mt-0.5">{value}</dd></div>)}</dl>}
        {order.delivery_notes && <p className="text-xs text-[color:var(--text-muted)] mt-4">Note: {order.delivery_notes}</p>}
        {order.pickup_address && <div className="mt-5 pt-4 border-t border-[color:var(--border-subtle)]"><p className="text-[10px] font-black uppercase tracking-[0.12em] text-[color:var(--text-secondary)]">Pickup</p><p className="text-sm mt-1">{order.pickup_address}</p>{order.pickup_landmark && <p className="text-xs text-[color:var(--text-muted)] mt-1">{order.pickup_landmark}</p>}</div>}
      </div>
    </div>
  );
}

function DeliveryPinPanel({ orderId }: { orderId: string }) {
  const generatePin = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<DeliveryPinOut>(`/delivery/orders/${orderId}/pin`);
      return data;
    },
  });

  return (
    <div className="roadman-card p-6">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-none bg-[color:var(--bg-soft)] grid place-items-center text-[color:var(--roadman-green)] shrink-0"><KeyRound size={20} /></span>
        <div className="flex-1">
          <h2 className="text-lg font-extrabold">Delivery PIN</h2>
          <p className="text-xs leading-5 text-[color:var(--text-secondary)] mt-1">Generate a current PIN only when you are ready to hand over the order. Your partner must verify it before completing delivery.</p>
          {generatePin.data && (
            <div className="mt-4 rounded-none bg-[color:var(--bg-soft)] p-4" aria-live="polite">
              <p className="text-[10px] font-black uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Share only with your assigned partner</p>
              <p className="text-3xl font-black tracking-[0.25em] text-[color:var(--roadman-green)] mt-2">{generatePin.data.delivery_pin}</p>
              <p className="text-xs text-[color:var(--text-muted)] mt-2">Valid until {formatDate(generatePin.data.expires_at)}. Generating a new PIN immediately replaces this one.</p>
            </div>
          )}
          {generatePin.isError && <div className="error-banner mt-4" role="alert">{errorMessage(generatePin.error)}</div>}
          <button type="button" className="roadman-btn-primary px-5 py-2.5 text-xs mt-4" disabled={generatePin.isPending} onClick={() => generatePin.mutate()}>
            {generatePin.isPending ? <><Loader2 size={15} className="animate-spin" /> Generating…</> : generatePin.data ? "Generate a new PIN" : "Generate delivery PIN"}
          </button>
        </div>
      </div>
    </div>
  );
}

function DeliveryProofPanel({ orderId, deliveredAt }: { orderId: string; deliveredAt: string | null }) {
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (proofUrl) URL.revokeObjectURL(proofUrl);
    };
  }, [proofUrl]);

  const loadProof = async () => {
    setError(null);
    setLoading(true);
    try {
      const response = await api.get<Blob>(`/delivery/orders/${orderId}/proof`, { responseType: "blob" });
      setProofUrl(URL.createObjectURL(response.data));
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="roadman-card p-6">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-none bg-[color:var(--bg-soft)] grid place-items-center text-[color:var(--roadman-green)] shrink-0"><Camera size={20} /></span>
        <div className="flex-1">
          <h2 className="text-lg font-extrabold">Delivery proof</h2>
          <p className="text-xs leading-5 text-[color:var(--text-secondary)] mt-1">{deliveredAt ? `Delivered ${formatDate(deliveredAt)}. ` : ""}Proof is private to you, your assigned partner and authorised RoadMan operations.</p>
          {error && <div className="error-banner mt-4" role="alert">{error}</div>}
          {proofUrl ? (
            <div className="mt-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- Authenticated proof uses a local blob URL. */}
              <img src={proofUrl} alt="Delivery proof uploaded by the assigned partner" className="max-h-96 w-full rounded-none border border-[color:var(--border-subtle)] object-contain" />
            </div>
          ) : (
            <button type="button" className="role-secondary-button mt-4" disabled={loading} onClick={loadProof}>{loading ? <><Loader2 size={15} className="animate-spin" /> Loading proof…</> : "View delivery proof"}</button>
          )}
        </div>
      </div>
    </div>
  );
}
