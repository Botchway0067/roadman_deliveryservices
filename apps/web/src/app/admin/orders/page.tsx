"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertCircle, BadgeCheck, ClipboardList, RefreshCw, Search } from "lucide-react";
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

type OrderGroup = "all" | "active" | "completed" | "attention";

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

const ACTIVE_STATUSES = new Set([
  "placed",
  "paid",
  "accepted",
  "preparing",
  "ready",
  "rider_assigned",
  "picked_up",
]);
const COMPLETED_STATUSES = new Set(["delivered", "completed"]);

function matchesGroup(status: string, group: OrderGroup): boolean {
  if (group === "all") return true;
  if (group === "active") return ACTIVE_STATUSES.has(status);
  if (group === "completed") return COMPLETED_STATUSES.has(status);
  return !ACTIVE_STATUSES.has(status) && !COMPLETED_STATUSES.has(status);
}

export default function AdminOrdersPage() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState<OrderGroup>("all");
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

  const orders = ordersQuery.data ?? [];
  const normalizedSearch = search.trim().toLowerCase();
  const filteredOrders = orders.filter((order) => {
    const matchesStage = matchesGroup(order.status, groupFilter);
    const matchesStatus = statusFilter === "all" || order.status === statusFilter;
    const matchesSearch = !normalizedSearch || [
      order.id,
      order.customer_name,
      order.vendor_name,
      order.rider_name ?? "",
      order.delivery_address,
    ].some((value) => value.toLowerCase().includes(normalizedSearch));
    return matchesStage && matchesStatus && matchesSearch;
  });

  const activeCount = orders.filter((order) => ACTIVE_STATUSES.has(order.status)).length;
  const completedCount = orders.filter((order) => COMPLETED_STATUSES.has(order.status)).length;
  const attentionCount = orders.length - activeCount - completedCount;
  const totalValue = orders.reduce((total, order) => total + order.total_pesewas, 0);

  const changeGroup = (value: OrderGroup) => {
    setGroupFilter(value);
    if (statusFilter !== "all" && !matchesGroup(statusFilter, value)) {
      setStatusFilter("all");
    }
  };

  const groupTabs: AdminTabOption<OrderGroup>[] = [
    { value: "all", label: "All orders", count: orders.length },
    { value: "active", label: "In progress", count: activeCount },
    { value: "completed", label: "Completed", count: completedCount },
    { value: "attention", label: "Needs attention", count: attentionCount },
  ];

  return (
    <RoleGuard role="admin">
      <WorkspaceShell role="admin">
        <div className="stack">
          <AdminPageHeader
            title="Order operations"
            description="Monitor the latest 100 orders, fulfillment progress and rider assignments. The list refreshes automatically every 30 seconds."
            icon={ClipboardList}
            backHref="/admin"
            actions={
              <button
                type="button"
                className="role-secondary-button"
                disabled={ordersQuery.isFetching}
                onClick={() => void ordersQuery.refetch()}
              >
                <RefreshCw size={16} className={ordersQuery.isFetching ? "animate-spin" : undefined} /> Refresh orders
              </button>
            }
          />

          <section className="admin-stat-grid" aria-label="Order statistics">
            <WorkspaceStat
              label="Orders loaded"
              value={orders.length}
              detail="Latest 100 orders"
              icon={ClipboardList}
            />
            <WorkspaceStat
              label="In progress"
              value={activeCount}
              detail="Placed through picked up"
              icon={Activity}
            />
            <WorkspaceStat
              label="Completed"
              value={completedCount}
              detail="Delivered or completed"
              icon={BadgeCheck}
            />
            <WorkspaceStat
              label="Needs attention"
              value={attentionCount}
              detail="Cancelled, failed, refunded or disputed"
              icon={AlertCircle}
            />
          </section>

          <section className="panel">
            <div className="panel-header">
              <div>
                <h2>All orders</h2>
                <p>Newest first. {formatPesewas(totalValue)} combined value across the loaded orders.</p>
              </div>
              {ordersQuery.data ? (
                <span className="status-badge">{filteredOrders.length} showing</span>
              ) : null}
            </div>

            <div className="panel-body admin-panel-toolbar">
              <AdminTabs
                options={groupTabs}
                value={groupFilter}
                onChange={changeGroup}
                ariaLabel="Filter orders by fulfillment stage"
              />
              <div className="admin-toolbar">
                <label className="admin-search">
                  <span className="sr-only">Search orders</span>
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Search order, customer, vendor, rider or address"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </label>
                <label>
                  <span className="sr-only">Filter orders by exact status</span>
                  <select
                    className="auth-input admin-select"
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
                  <span className="admin-result-count">
                    {filteredOrders.length} of {ordersQuery.data.length} orders
                  </span>
                ) : null}
              </div>
            </div>

            {ordersQuery.isLoading ? (
              <WorkspaceLoading />
            ) : ordersQuery.isError ? (
              <div className="panel-body">
                <WorkspaceError message={`Could not load orders: ${errorMessage(ordersQuery.error)}`} />
                <button type="button" className="role-secondary-button" onClick={() => void ordersQuery.refetch()}>
                  Retry
                </button>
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
                description="Try another search, stage or status filter."
                icon={Search}
              />
            ) : (
              <div className="data-table-wrap">
                <table className="data-table admin-orders-table">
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
                        <td>
                          <span
                            className="block max-w-[240px] break-words text-[11.5px] leading-relaxed text-[color:var(--text-muted)]"
                            title={order.delivery_address}
                          >
                            {order.delivery_address}
                          </span>
                        </td>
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
