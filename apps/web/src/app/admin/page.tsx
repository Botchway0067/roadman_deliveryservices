"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, ReceiptText, Store, Users, WalletCards } from "lucide-react";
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
import { errorMessage, formatDate, formatPesewas } from "@/lib/workspace";

type AdminOverview = {
  total_users: number;
  customers: number;
  vendors: number;
  riders: number;
  admins: number;
  total_orders: number;
  active_orders: number;
  delivered_orders: number;
  gross_sales_pesewas: number;
  active_vendors: number;
  available_riders: number;
};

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

export default function AdminOverviewPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";

  const overviewQuery = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: async () => {
      const { data } = await api.get<AdminOverview>("/admin/overview");
      return data;
    },
    enabled: isAdmin,
  });

  const ordersQuery = useQuery({
    queryKey: ["admin", "orders"],
    queryFn: async () => {
      const { data } = await api.get<AdminOrder[]>("/admin/orders");
      return data;
    },
    enabled: isAdmin,
    refetchInterval: 30_000,
  });

  const overview = overviewQuery.data;
  const recentOrders = ordersQuery.data?.slice(0, 6) ?? [];

  return (
    <RoleGuard role="admin">
      <WorkspaceShell role="admin">
        <div className="stack">
          <header className="workspace-heading">
            <div>
              <span className="workspace-eyebrow">Admin console</span>
              <h1>Platform overview</h1>
              <p>Monitor people, vendors and delivery operations across RoadMan.</p>
            </div>
            <div className="workspace-heading-actions">
              <Link href="/admin/orders" className="role-primary-button">
                <ReceiptText size={16} /> Monitor orders
              </Link>
              <Link href="/admin/users" className="role-secondary-button">
                <Users size={16} /> Manage users
              </Link>
              <Link href="/admin/vendors" className="role-secondary-button">
                <Store size={16} /> Review vendors
              </Link>
            </div>
          </header>

          {overviewQuery.isLoading ? (
            <section className="panel"><WorkspaceLoading /></section>
          ) : overviewQuery.isError ? (
            <WorkspaceError message={`Could not load platform overview: ${errorMessage(overviewQuery.error)}`} />
          ) : overview ? (
            <div className="stat-grid">
              <WorkspaceStat
                label="Total users"
                value={overview.total_users}
                detail={`${overview.customers} customers`}
                icon={Users}
              />
              <WorkspaceStat
                label="Total orders"
                value={overview.total_orders}
                detail={`${overview.active_orders} active now`}
                icon={ClipboardList}
              />
              <WorkspaceStat
                label="Gross sales"
                value={formatPesewas(overview.gross_sales_pesewas)}
                detail="Delivered and completed orders"
                icon={WalletCards}
              />
              <WorkspaceStat
                label="Active vendors"
                value={overview.active_vendors}
                detail={`${overview.vendors} vendor accounts`}
                icon={Store}
              />
            </div>
          ) : null}

          <div className="workspace-grid">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2>Recent orders</h2>
                  <p>The six latest orders across the platform.</p>
                </div>
                <Link href="/admin/orders" className="role-secondary-button">View all</Link>
              </div>
              {ordersQuery.isLoading ? (
                <WorkspaceLoading />
              ) : ordersQuery.isError ? (
                <div className="panel-body">
                  <WorkspaceError message={`Could not load recent orders: ${errorMessage(ordersQuery.error)}`} />
                </div>
              ) : recentOrders.length === 0 ? (
                <WorkspaceEmpty
                  title="No orders yet"
                  description="New customer orders will appear here as soon as they are placed."
                  icon={ClipboardList}
                />
              ) : (
                <div className="data-table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Order</th>
                        <th scope="col">Customer / vendor</th>
                        <th scope="col">Rider</th>
                        <th scope="col">Total</th>
                        <th scope="col">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentOrders.map((order) => (
                        <tr key={order.id}>
                          <td>
                            <strong>#{order.id.slice(0, 8).toUpperCase()}</strong>
                            <span>{formatDate(order.created_at)}</span>
                          </td>
                          <td>
                            <strong>{order.customer_name}</strong>
                            <span>{order.vendor_name}</span>
                          </td>
                          <td>
                            {order.rider_name ?? <WorkspaceStatus status="unassigned" />}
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

            <aside className="stack">
              {overviewQuery.isLoading ? (
                <section className="panel"><WorkspaceLoading /></section>
              ) : overviewQuery.isError ? (
                <WorkspaceError message="Operational breakdown is unavailable." />
              ) : overview ? (
                <section className="panel">
                  <div className="panel-header">
                    <div>
                      <h2>Operational breakdown</h2>
                      <p>Account mix and delivery capacity.</p>
                    </div>
                  </div>
                  <div className="panel-body stack">
                    <section>
                      <h3 className="mb-3 text-[10px] font-black uppercase tracking-[0.12em] text-[#8a8692]">User roles</h3>
                      <dl className="stack">
                        {[
                          ["Customers", overview.customers],
                          ["Vendors", overview.vendors],
                          ["Riders", overview.riders],
                          ["Admins", overview.admins],
                        ].map(([label, value]) => (
                          <div key={label} className="flex items-center justify-between gap-4 text-xs">
                            <dt className="text-[#77737f]">{label}</dt>
                            <dd className="font-extrabold text-[#26232c]">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                    <section className="border-t border-[#ececf0] pt-4">
                      <h3 className="mb-3 text-[10px] font-black uppercase tracking-[0.12em] text-[#8a8692]">Operations</h3>
                      <dl className="stack">
                        {[
                          ["Active orders", overview.active_orders],
                          ["Delivered orders", overview.delivered_orders],
                          ["Active vendors", overview.active_vendors],
                          ["Available riders", overview.available_riders],
                        ].map(([label, value]) => (
                          <div key={label} className="flex items-center justify-between gap-4 text-xs">
                            <dt className="text-[#77737f]">{label}</dt>
                            <dd className="font-extrabold text-[#26232c]">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  </div>
                </section>
              ) : null}
            </aside>
          </div>
        </div>
      </WorkspaceShell>
    </RoleGuard>
  );
}
