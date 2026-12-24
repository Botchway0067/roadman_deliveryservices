"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Megaphone as Broadcast, Package, ShoppingBag } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { RoleGuard } from "@/components/RoleGuard";
import {
  WorkspaceEmpty,
  WorkspaceError,
  WorkspaceHero,
  WorkspaceLoading,
  WorkspaceStatus,
} from "@/components/WorkspaceUi";
import { api } from "@/lib/api";
import { DELIVERY_MODES, type DeliveryMode, type DeliveryPriority, type DeliveryQuote, type DispatchStatus } from "@/lib/delivery";
import { errorMessage, formatDate, formatPesewas } from "@/lib/workspace";
import { vendorCategoryLabel, type VendorCategory } from "@/lib/marketplace";

type OrderItem = {
  product_id: string;
  product_name: string;
  quantity: number;
  line_total_pesewas: number;
};

type Order = {
  id: string;
  status: string;
  total_pesewas: number;
  delivery_address: string;
  delivery_mode: DeliveryMode | null;
  delivery_priority: DeliveryPriority | null;
  dispatch_status: DispatchStatus;
  items: OrderItem[];
};

type OrderRequest = {
  id: string;
  status: "open" | "awaiting_confirmation" | "accepted" | "cancelled" | "expired";
  vendor_category: VendorCategory;
  item_name: string;
  quantity: number;
  offer_count: number;
  order_id: string | null;
  delivery_mode: DeliveryMode | null;
  accepted_vendor_name: string | null;
  final_quote: DeliveryQuote | null;
  created_at: string;
};

type OrderFilter = "all" | "active" | "delivered";

const CLOSED_STATUSES = new Set(["delivered", "completed", "cancelled", "payment_failed", "refunded", "disputed"]);

export default function OrdersPage() {
  return (
    <RoleGuard role="customer">
      <CustomerShell>
        <OrdersContent />
      </CustomerShell>
    </RoleGuard>
  );
}

function OrdersContent() {
  const [filter, setFilter] = useState<OrderFilter>("all");
  const { data: ordersData, isLoading, isError, error } = useQuery({
    queryKey: ["orders"],
    queryFn: async () => {
      const { data } = await api.get<Order[]>("/orders");
      return data;
    },
    refetchInterval: 15_000,
  });

  const requestsQuery = useQuery({
    queryKey: ["order-requests"],
    queryFn: async () => {
      const { data } = await api.get<OrderRequest[]>("/order-requests");
      return data;
    },
    refetchInterval: 15_000,
  });

  const orders = ordersData ?? [];
  const activeOrders = orders.filter((order) => !CLOSED_STATUSES.has(order.status));
  const deliveredOrders = orders.filter((order) => order.status === "delivered" || order.status === "completed");
  const deliveredValue = deliveredOrders.reduce((total, order) => total + order.total_pesewas, 0);
  const visibleOrders = filter === "active"
    ? activeOrders
    : filter === "delivered"
      ? deliveredOrders
      : orders;
  const filters: { value: OrderFilter; label: string; count: number }[] = [
    { value: "all", label: "All orders", count: orders.length },
    { value: "active", label: "In progress", count: activeOrders.length },
    { value: "delivered", label: "Delivered", count: deliveredOrders.length },
  ];

  return (
    <section className="customer-page max-w-3xl mx-auto">
      <WorkspaceHero
        eyebrow="Customer orders"
        title="Your orders"
        description="Follow live deliveries, revisit past handovers and keep vendor broadcast requests in one calm place."
        icon={ShoppingBag}
        signals={[
          { label: "In progress", value: isLoading ? "—" : activeOrders.length, detail: "Live and upcoming" },
          { label: "Delivered", value: isLoading ? "—" : deliveredOrders.length, detail: "Completed handovers" },
          { label: "Delivered value", value: isLoading ? "—" : formatPesewas(deliveredValue), detail: "Across delivered orders" },
          { label: "Vendor requests", value: requestsQuery.isLoading ? "—" : requestsQuery.data?.length ?? 0, detail: "Broadcast requests" },
        ]}
        actions={(
          <Link href="/order" className="role-primary-button">
            <ShoppingBag size={16} /> Browse marketplace
          </Link>
        )}
      />

      {requestsQuery.isSuccess && (requestsQuery.data?.length ?? 0) > 0 && (
        <section className="mb-8" aria-labelledby="vendor-requests-heading">
          <div className="flex items-center justify-between mb-3">
            <h2 id="vendor-requests-heading" className="text-lg font-extrabold flex items-center gap-2"><Broadcast size={19} className="text-[color:var(--roadman-green)]" /> Vendor requests</h2>
            <span className="status-badge">{requestsQuery.data?.length}</span>
          </div>
          <div className="flex flex-col gap-3">
            {requestsQuery.data?.slice(0, 6).map((request) => (
              <Link key={request.id} href={`/requests/${request.id}`} className="roadman-card p-5 hover:-translate-y-0.5 hover:shadow-lg transition flex items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-2"><WorkspaceStatus status={request.status} /><span className="text-[10px] font-bold text-[color:var(--text-muted)]">#{request.id.slice(0, 8).toUpperCase()}</span></div>
                  <p className="font-bold text-sm truncate">{request.quantity}× {request.item_name}</p>
                  <p className="text-xs text-[color:var(--text-muted)] mt-1">{vendorCategoryLabel(request.vendor_category)} · {request.offer_count} vendors notified · {formatDate(request.created_at)}</p>
                  {request.status === "awaiting_confirmation" && <p className="text-xs font-extrabold text-[color:var(--roadman-green)] mt-2">Review {request.accepted_vendor_name ?? "vendor"}&apos;s final quote{request.final_quote ? ` · ${formatPesewas(request.final_quote.total_pesewas)}` : ""}</p>}
                </div>
                <ArrowRight size={16} className="text-[color:var(--text-muted)] shrink-0" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {isLoading ? (
        <div className="panel"><WorkspaceLoading /></div>
      ) : isError ? (
        <WorkspaceError message={`Could not load your orders. ${errorMessage(error)}`} />
      ) : !orders.length ? (
        <div className="panel">
          <WorkspaceEmpty
            icon={Package}
            title="No orders yet"
            description="Your order history will appear here after your first delivery."
          />
          <div className="text-center pb-7"><Link href="/order" className="roadman-btn-primary px-6 py-3 text-sm"><ShoppingBag size={16} /> Browse marketplace</Link></div>
        </div>
      ) : (
        <>
          <div className="customer-filter-row" role="group" aria-label="Filter orders">
            {filters.map((item) => (
              <button
                key={item.value}
                type="button"
                className={`category-chip${filter === item.value ? " active" : ""}`}
                aria-pressed={filter === item.value}
                onClick={() => setFilter(item.value)}
              >
                {item.label} <span className="opacity-70">{item.count}</span>
              </button>
            ))}
            <span className="ml-auto text-xs font-semibold text-[color:var(--text-muted)]">
              Showing {visibleOrders.length} of {orders.length}
            </span>
          </div>

          {visibleOrders.length === 0 ? (
            <div className="panel">
              <WorkspaceEmpty
                icon={Package}
                title={filter === "active" ? "No orders in progress" : "No delivered orders yet"}
                description={filter === "active" ? "When you place a new order it will appear here with live tracking." : "Completed deliveries will collect here for easy reference."}
              />
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {visibleOrders.map((order) => {
                const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
                return (
                  <Link
                    key={order.id}
                    href={`/orders/${order.id}`}
                    className="roadman-card p-5 hover:-translate-y-0.5 hover:shadow-lg transition flex items-center justify-between gap-4"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <WorkspaceStatus status={order.status} />
                        <WorkspaceStatus status={order.dispatch_status} />
                        <span className="text-[10px] font-bold text-[color:var(--text-muted)]">#{order.id.slice(0, 8).toUpperCase()}</span>
                      </div>
                      <p className="font-bold text-sm truncate">
                        {itemCount} {itemCount === 1 ? "item" : "items"} · {order.items.map((item) => item.product_name).slice(0, 2).join(", ")}
                        {order.items.length > 2 ? "…" : ""}
                      </p>
                      <p className="text-xs text-[color:var(--text-muted)] truncate mt-1">{order.delivery_mode ? DELIVERY_MODES[order.delivery_mode].label : "Delivery"} · {order.delivery_priority?.replaceAll("_", " ") ?? "standard"} priority</p>
                      <p className="text-xs text-[color:var(--text-muted)] truncate mt-1">{order.delivery_address}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-extrabold text-[color:var(--roadman-green)]">{formatPesewas(order.total_pesewas)}</p>
                      <ArrowRight size={16} className="text-[color:var(--text-muted)] ml-auto mt-2" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
