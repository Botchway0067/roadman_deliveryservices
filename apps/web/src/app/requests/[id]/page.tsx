"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Megaphone as Broadcast,
  Package,
  Store,
  XCircle,
} from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { RoleGuard } from "@/components/RoleGuard";
import { WorkspaceEmpty, WorkspaceLoading, WorkspaceStatus } from "@/components/WorkspaceUi";
import { api } from "@/lib/api";
import { DELIVERY_MODES, type DeliveryMode, type DeliveryPriority, type DeliveryQuote } from "@/lib/delivery";
import { vendorCategoryLabel, type VendorCategory } from "@/lib/marketplace";
import { errorMessage, formatDate, formatPesewas } from "@/lib/workspace";

type OrderRequest = {
  id: string;
  vendor_category: VendorCategory;
  item_name: string;
  quantity: number;
  delivery_address: string;
  delivery_notes: string | null;
  status: "open" | "awaiting_confirmation" | "accepted" | "cancelled" | "expired";
  offer_count: number;
  order_id: string | null;
  delivery_mode: DeliveryMode | null;
  delivery_priority: DeliveryPriority | null;
  accepted_offer_id: string | null;
  accepted_vendor_name: string | null;
  final_quote: DeliveryQuote | null;
  expires_at: string;
  created_at: string;
};

const STATUS_COPY: Record<OrderRequest["status"], { title: string; description: string }> = {
  open: {
    title: "Waiting for a vendor",
    description: "Matching vendors can accept while they have inventory, or decline so another vendor can respond.",
  },
  awaiting_confirmation: {
    title: "Review your vendor’s final quote",
    description: "A vendor accepted your request. Review its final product and delivery price, then confirm to create the order and reserve stock.",
  },
  accepted: {
    title: "Vendor order confirmed",
    description: "Your vendor order is confirmed. Follow its preparation and delivery progress from the order page.",
  },
  cancelled: {
    title: "Request cancelled",
    description: "Vendors can no longer accept this request. You can browse the marketplace to start another order.",
  },
  expired: {
    title: "No vendor accepted in time",
    description: "This request expired without a confirmed vendor. Nothing was ordered; you can send a new request.",
  },
};

export default function RequestDetailPage() {
  return (
    <RoleGuard role="customer">
      <CustomerShell><RequestDetailContent /></CustomerShell>
    </RoleGuard>
  );
}

function RequestDetailContent() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const requestId = params.id as string;
  const { data: request, isLoading, isError, error } = useQuery({
    queryKey: ["order-request", requestId],
    queryFn: async () => {
      const { data } = await api.get<OrderRequest>(`/order-requests/${requestId}`);
      return data;
    },
    refetchInterval: 10_000,
  });
  const cancelRequest = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<OrderRequest>(`/order-requests/${requestId}/cancel`);
      return data;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["order-request", requestId], updated);
      void queryClient.invalidateQueries({ queryKey: ["order-requests"] });
    },
  });
  const confirmRequest = useMutation({
    mutationFn: async (offerId: string) => {
      const { data } = await api.post<OrderRequest>(`/order-requests/${requestId}/confirm`, { offer_id: offerId });
      return data;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["order-request", requestId], updated);
      void queryClient.invalidateQueries({ queryKey: ["order-requests"] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      if (updated.order_id) router.push(`/orders/${updated.order_id}`);
    },
  });

  if (isLoading) {
    return <section className="customer-page max-w-3xl mx-auto"><div className="panel"><WorkspaceLoading /></div></section>;
  }
  if (isError || !request) {
    return (
      <section className="customer-page max-w-3xl mx-auto">
        <Link href="/orders" className="home-text-link mb-6"><ArrowLeft size={15} /> Orders and requests</Link>
        <div className="panel"><WorkspaceEmpty icon={Package} title="Request not found" description={errorMessage(error)} /><div className="text-center pb-7"><button type="button" className="roadman-btn-primary px-6 py-3 text-sm" onClick={() => router.push("/orders")}>Back to orders</button></div></div>
      </section>
    );
  }

  const copy = STATUS_COPY[request.status];
  const canCancel = request.status === "open" || request.status === "awaiting_confirmation";
  const StatusIcon = request.status === "accepted" || request.status === "awaiting_confirmation"
    ? CheckCircle2
    : request.status === "open"
      ? Clock
      : XCircle;
  const finalQuote = request.final_quote;

  return (
    <section className="customer-page max-w-3xl mx-auto">
      <Link href="/orders" className="home-text-link mb-6"><ArrowLeft size={15} /> Orders and requests</Link>
      <div className="roadman-card p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <span className="w-12 h-12 rounded-none bg-[color:var(--bg-soft)] grid place-items-center text-[color:var(--roadman-green)]"><Broadcast size={24} /></span>
          <WorkspaceStatus status={request.status} />
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight">{copy.title}</h1>
        <p className="text-sm leading-6 text-[color:var(--text-secondary)] mt-3">{copy.description}</p>
        <div className="mt-6 flex items-center gap-3 rounded-none bg-[color:var(--bg-soft)] p-4">
          <StatusIcon size={20} className="text-[color:var(--roadman-teal)] shrink-0" />
          <div>
            <p className="text-sm font-bold">{request.quantity}× {request.item_name}</p>
            <p className="text-xs text-[color:var(--text-muted)] mt-1">{vendorCategoryLabel(request.vendor_category)} · {request.offer_count} matching {request.offer_count === 1 ? "vendor" : "vendors"} notified</p>
          </div>
        </div>
        <p className="text-xs text-[color:var(--text-muted)] mt-4">Request #{request.id.slice(0, 8).toUpperCase()} · Sent {formatDate(request.created_at)} · Vendor response window ends {formatDate(request.expires_at)}</p>
        {request.delivery_mode && (
          <p className="text-xs text-[color:var(--text-secondary)] mt-2 font-bold">{DELIVERY_MODES[request.delivery_mode].label} · {request.delivery_priority?.replaceAll("_", " ")} priority</p>
        )}

        {request.status === "awaiting_confirmation" && (
          <div className="mt-6 rounded-none border border-[color:var(--border-subtle)] p-5">
            <div className="flex items-start gap-3 mb-5">
              <span className="w-10 h-10 rounded-none bg-[color:var(--bg-soft)] grid place-items-center text-[color:var(--roadman-green)] shrink-0"><Store size={20} /></span>
              <div><p className="text-xs text-[color:var(--text-muted)]">Accepted by</p><p className="font-extrabold">{request.accepted_vendor_name ?? "Matching vendor"}</p></div>
            </div>
            {finalQuote ? (
              <>
                <div className="flex flex-col gap-3 text-sm">
                  <div className="flex justify-between gap-4"><span className="text-[color:var(--text-secondary)]">Items subtotal</span><span className="font-semibold">{formatPesewas(finalQuote.subtotal_pesewas)}</span></div>
                  <div className="flex justify-between gap-4"><span className="text-[color:var(--text-secondary)]">{DELIVERY_MODES[finalQuote.mode].label} delivery</span><span className="font-semibold">{formatPesewas(finalQuote.delivery_fee_pesewas)}</span></div>
                  <div className="flex justify-between gap-4"><span className="text-[color:var(--text-secondary)]">Service fee</span><span className="font-semibold">{formatPesewas(finalQuote.service_fee_pesewas)}</span></div>
                  <div className="flex justify-between gap-4 font-extrabold text-base pt-3 border-t border-[color:var(--border-subtle)]"><span>Final total</span><span className="text-[color:var(--roadman-green)]">{formatPesewas(finalQuote.total_pesewas)}</span></div>
                </div>
                <p className="text-xs text-[color:var(--text-muted)] mt-4">Estimated delivery: {finalQuote.delivery_eta_minutes} min · {finalQuote.distance_km.toFixed(1)} km · Quote expires {formatDate(finalQuote.expires_at)}</p>
                {finalQuote.limitations.length > 0 && <p className="text-xs leading-5 text-[color:var(--text-muted)] mt-2">{finalQuote.limitations.join(" · ")}</p>}
              </>
            ) : (
              <p className="text-sm text-[color:var(--text-secondary)]">The final quote is being prepared. Refresh this page in a moment.</p>
            )}
          </div>
        )}

        {(cancelRequest.isError || confirmRequest.isError) && <div className="error-banner mt-5" role="alert">{errorMessage(cancelRequest.error ?? confirmRequest.error)}</div>}
        <div className="flex flex-wrap gap-3 mt-6">
          {request.status === "awaiting_confirmation" && (
            <button
              type="button"
              className="roadman-btn-primary px-6 py-3 text-sm"
              disabled={!request.accepted_offer_id || !finalQuote || confirmRequest.isPending}
              onClick={() => request.accepted_offer_id && confirmRequest.mutate(request.accepted_offer_id)}
            >
              {confirmRequest.isPending ? <><Loader2 size={16} className="animate-spin" /> Confirming…</> : <>Confirm & place order <ArrowRight size={16} /></>}
            </button>
          )}
          {request.status === "accepted" && request.order_id && <Link href={`/orders/${request.order_id}`} className="roadman-btn-primary px-6 py-3 text-sm">Track your order <ArrowRight size={16} /></Link>}
          {canCancel && <button type="button" className="role-secondary-button" disabled={cancelRequest.isPending || confirmRequest.isPending} onClick={() => cancelRequest.mutate()}>{cancelRequest.isPending ? <><Loader2 size={15} className="animate-spin" /> Cancelling…</> : "Cancel request"}</button>}
          {(request.status === "cancelled" || request.status === "expired") && <Link href="/order" className="roadman-btn-primary px-6 py-3 text-sm">Browse marketplace</Link>}
        </div>
      </div>
      <div className="roadman-card p-6 mt-5">
        <h2 className="text-[10px] font-black uppercase tracking-[0.12em] text-[color:var(--text-secondary)] mb-3 flex items-center gap-2"><MapPin size={16} className="text-[color:var(--roadman-green)]" /> Delivery address</h2>
        <p className="text-sm">{request.delivery_address}</p>
        {request.delivery_notes && <p className="text-xs text-[color:var(--text-muted)] mt-2">Note: {request.delivery_notes}</p>}
      </div>
    </section>
  );
}
