"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ClipboardList, RefreshCw, Search } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  WorkspaceEmpty,
  WorkspaceError,
  WorkspaceLoading,
  WorkspaceStatus,
} from "@/components/WorkspaceUi";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { errorMessage, formatDate, formatPesewas, statusLabel } from "@/lib/workspace";

type AdminOrder = {
  id: string;
  status: string;
  customer_name: string;
  vendor_name: string;
  rider_name: string | null;
  total_pesewas: number;
  delivery_address: string;
  created_at: string;
};

const ORDER_STATUSES = [
  "placed",
  "paid",
  "accepted",
  "preparing",
  "ready",
  "rider_assigned",
  "picked_up",
  "delivered",
  "completed",
  "cancelled",
  "payment_failed",
  "refunded",
  "disputed",
];

export default function AdminOrdersPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const isAdmin = user?.role === "admin";

  const ordersQuery = useQuery({
    queryKey: ["admin", "orders"],
    queryFn: async () => {
      const { data } = await api.get<AdminOrder[]>("/admin/orders");
      return data;
    },
    enabled: isAdmin,
    refetchInterval: 30_000,
  });

  const normalizedSearch = search.trim().toLowerCase();
  const filteredOrders = (ordersQuery.data ?? []).filter((order) => {
    const matchesStatus = statusFilter === "all" || order.status === statusFilter;
    const matchesSearch = [
      order.id,
      order.customer_name,
      order.vendor_name,
      order.rider_name ?? "",
      order.delivery_address,
    ].some((value) => value.toLowerCase().includes(normalizedSearch));
    return matchesStatus && matchesSearch;
  });

  return (
    <RoleGuard role="admin">
      <WorkspaceShell role="admin">
        <div className="stack">
          <header className="workspace-heading">
            <div>
              <span className="workspace-eyebrow">Admin console</span>
              <h1>Order operations</h1>
              <p>Monitor the latest 100 orders, fulfillment status and rider assignments.</p>
            </div>
            <div className="workspace-heading-actions">
              <Link href="/admin" className="role-secondary-button"><ArrowLeft size={16} /> Back to overview</Link>
              <button
                type="button"
                className="role-secondary-button"
                disabled={ordersQuery.isFetching}
                onClick={() => void ordersQuery.refetch()}
              >
                <RefreshCw size={16} /> Refresh orders
              </button>
            </div>
          </header>

          <div className="catalog-toolbar">
            <label className="w-full max-w-md">
              <span className="sr-only">Search orders</span>
              <input
                type="search"
                className="auth-input"
                placeholder="Search order, customer, vendor, rider or address"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <label>
              <span className="sr-only">Filter orders by status</span>
              <select
                className="role-secondary-button"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="all">All statuses</option>
                {ORDER_STATUSES.map((status) => (
                  <option key={status} value={status}>{statusLabel(status)}</option>
                ))}
              </select>
            </label>
            {ordersQuery.data ? (
              <span className="text-xs font-semibold text-[color:var(--text-muted)]">
                {filteredOrders.length} of {ordersQuery.data.length} orders
              </span>
            ) : null}
          </div>

          <section className="panel">
            <div className="panel-header">
              <div>
                <h2>All orders</h2>
                <p>Newest first, with the latest 100 orders shown.</p>
              </div>
              {ordersQuery.data ? <span className="status-badge">{ordersQuery.data.length} loaded</span> : null}
            </div>

            {ordersQuery.isLoading ? (
              <WorkspaceLoading />
            ) : ordersQuery.isError ? (
              <div className="panel-body">
                <WorkspaceError message={`Could not load orders: ${errorMessage(ordersQuery.error)}`} />
              </div>
            ) : ordersQuery.data?.length === 0 ? (
              <WorkspaceEmpty
                title="No orders found"
                description="Customer orders will appear here as soon as they are placed."
                icon={ClipboardList}
              />
            ) : filteredOrders.length === 0 ? (
              <WorkspaceEmpty
                title="No matching orders"
                description="Try a different search or order status."
                icon={Search}
              />
            ) : (
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Order</th>
                      <th scope="col">Customer / vendor</th>
                      <th scope="col">Rider</th>
                      <th scope="col">Delivery address</th>
                      <th scope="col">Total</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.map((order) => (
                      <tr key={order.id}>
                        <td>
                          <strong title={order.id}>#{order.id.slice(0, 8).toUpperCase()}</strong>
                          <span>{formatDate(order.created_at)}</span>
                        </td>
                        <td>
                          <strong>{order.customer_name}</strong>
                          <span>{order.vendor_name}</span>
                        </td>
                        <td>
                          <div className="flex flex-col items-start gap-1.5">
                            <span className="status-badge" data-status={order.rider_name ? "rider_assigned" : "unassigned"}>
                              {order.rider_name ? "Assigned" : "Unassigned"}
                            </span>
                            {order.rider_name ? <span>{order.rider_name}</span> : null}
                          </div>
                        </td>
                        <td><span className="max-w-[220px] break-words">{order.delivery_address}</span></td>
                        <td><strong>{formatPesewas(order.total_pesewas)}</strong></td>
                        <td><WorkspaceStatus status={order.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </WorkspaceShell>
    </RoleGuard>
  );
}
