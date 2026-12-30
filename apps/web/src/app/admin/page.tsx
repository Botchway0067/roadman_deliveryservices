"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ClipboardList, ReceiptText, Route, ShieldCheck, Store, Users, WalletCards } from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import {
  WorkspaceEmpty,
  WorkspaceError,
  WorkspaceHero,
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

type AdminVendorSummary = {
  id: string;
  verification_status: string;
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

  const verificationQuery = useQuery({
    queryKey: ["admin", "verification", "pending-count"],
    queryFn: async () => {
      const { data } = await api.get<{ id: string }[]>("/admin/verification?status=pending");
      return data;
    },
    enabled: isAdmin,
    refetchInterval: 60_000,
  });

  const vendorsQuery = useQuery({
    queryKey: ["admin", "vendors"],
    queryFn: async () => {
      const { data } = await api.get<AdminVendorSummary[]>("/admin/vendors");
      return data;
    },
    enabled: isAdmin,
  });

  const overview = overviewQuery.data;
  const recentOrders = ordersQuery.data?.slice(0, 6) ?? [];
  const pendingDocuments = verificationQuery.data?.length ?? null;
  const pendingVendors = vendorsQuery.data
    ? vendorsQuery.data.filter((vendor) => vendor.verification_status === "pending").length
    : null;

  const hubItems = [
    {
      href: "/admin/verification",
      title: "Verification centre",
      description: "Review KYC documents grouped by applicant",
      meta: pendingDocuments === null
        ? "Open review queue"
        : pendingDocuments > 0
          ? `${pendingDocuments} document${pendingDocuments === 1 ? "" : "s"} waiting for review`
          : "Review queue is clear",
      icon: ShieldCheck,
      tone: pendingDocuments ? "warn" : "default",
    },
    {
      href: "/admin/vendors",
      title: "Vendor oversight",
      description: "Approve, reject or suspend partner businesses",
      meta: pendingVendors === null
        ? overview ? `${overview.active_vendors} active vendors` : "Open vendor directory"
        : pendingVendors > 0
          ? `${pendingVendors} vendor${pendingVendors === 1 ? "" : "s"} pending review`
          : overview ? `${overview.active_vendors} active vendors` : "Open vendor directory",
      icon: Store,
      tone: pendingVendors ? "warn" : "default",
    },
    {
      href: "/admin/orders",
      title: "Order operations",
      description: "Track fulfillment status and rider assignments",
      meta: overview
        ? `${overview.active_orders} active · ${overview.total_orders} total orders`
        : "Monitor orders",
      icon: ReceiptText,
      tone: "default",
    },
    {
      href: "/admin/delivery",
      title: "Delivery operations",
      description: "Tune dispatch policy, partners and live dispatch",
      meta: overview
        ? `${overview.available_riders} riders available now`
        : "Configure and monitor dispatch",
      icon: Route,
      tone: "default",
    },
    {
      href: "/admin/users",
      title: "User management",
      description: "Accounts, contact verification and access control",
      meta: overview
        ? `${overview.total_users} accounts · ${overview.riders} riders`
        : "Manage users",
      icon: Users,
      tone: "default",
    },
  ];

  return (
    <RoleGuard role="admin">
      <WorkspaceShell role="admin">
        <div className="stack">
          <WorkspaceHero
            eyebrow="Admin console"
            title="Platform overview"
            description="Monitor people, vendors and delivery operations across RoadMan, with the queue that needs attention first."
            icon={ShieldCheck}
            signals={overview ? [
              { label: "Gross sales", value: formatPesewas(overview.gross_sales_pesewas), detail: `${overview.delivered_orders} delivered orders` },
              { label: "Total orders", value: overview.total_orders, detail: `${overview.active_orders} active now` },
              { label: "People", value: overview.total_users, detail: `${overview.customers} customers · ${overview.riders} riders` },
              { label: "Live capacity", value: overview.available_riders, detail: `${overview.active_vendors} active vendors` },
            ] : []}
            actions={<>
              <Link href="/admin/verification" className="role-primary-button">
                <ShieldCheck size={16} /> Review verification{pendingDocuments ? ` (${pendingDocuments})` : ""}
              </Link>
              <Link href="/admin/orders" className="role-secondary-button">
                <ReceiptText size={16} /> Monitor orders
              </Link>
            </>}
          />

          {overviewQuery.isLoading ? (
            <section className="panel"><WorkspaceLoading /></section>
          ) : overviewQuery.isError ? (
            <WorkspaceError message={`Could not load platform overview: ${errorMessage(overviewQuery.error)}`} />
          ) : overview ? (
            <div className="admin-stat-grid">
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

          <section className="admin-hub" aria-labelledby="admin-hub-heading">
            <div className="admin-hub-heading">
              <div>
                <span className="workspace-eyebrow">Operations hub</span>
                <h2 id="admin-hub-heading">Jump into an admin workspace</h2>
                <p>Every admin area, with the live queue that needs attention.</p>
              </div>
            </div>
            <div className="admin-hub-grid">
              {hubItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link key={item.href} href={item.href} className="admin-hub-card" data-tone={item.tone}>
                    <span className="admin-hub-icon" aria-hidden="true"><Icon size={20} /></span>
                    <span className="admin-hub-copy">
                      <strong>{item.title}</strong>
                      <small>{item.description}</small>
                    </span>
                    <ArrowRight size={16} className="admin-hub-arrow" aria-hidden="true" />
                    <span className="admin-hub-meta">{item.meta}</span>
                  </Link>
                );
              })}
            </div>
          </section>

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
              <section className="panel" aria-labelledby="verification-queue-heading">
                <div className="panel-header">
                  <div>
                    <h2 id="verification-queue-heading">Verification queue</h2>
                    <p>Documents waiting for an admin decision.</p>
                  </div>
                  <span className="status-badge" data-status={pendingDocuments ? "pending" : "approved"}>
                    {pendingDocuments === null ? "Checking" : `${pendingDocuments} pending`}
                  </span>
                </div>
                <div className="panel-body stack">
                  <p>
                    {pendingDocuments
                      ? "Review identity and business documents so new riders and vendors can start trading."
                      : "The review queue is clear. New uploads will appear here automatically."}
                  </p>
                  <Link href="/admin/verification" className="role-secondary-button">
                    Open verification hub <ArrowRight size={15} />
                  </Link>
                </div>
              </section>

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
                      <h3 className="mb-3 text-[10px] font-black uppercase tracking-[0.12em] text-[color:var(--text-muted)]">User roles</h3>
                      <dl className="stack">
                        {[
                          ["Customers", overview.customers],
                          ["Vendors", overview.vendors],
                          ["Riders", overview.riders],
                          ["Admins", overview.admins],
                        ].map(([label, value]) => (
                          <div key={label} className="flex items-center justify-between gap-4 text-xs">
                            <dt className="text-[color:var(--text-secondary)]">{label}</dt>
                            <dd className="font-extrabold text-[color:var(--text-primary)]">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                    <section className="border-t border-[color:var(--border-subtle)] pt-4">
                      <h3 className="mb-3 text-[10px] font-black uppercase tracking-[0.12em] text-[color:var(--text-muted)]">Operations</h3>
                      <dl className="stack">
                        {[
                          ["Active orders", overview.active_orders],
                          ["Delivered orders", overview.delivered_orders],
                          ["Active vendors", overview.active_vendors],
                          ["Available riders", overview.available_riders],
                        ].map(([label, value]) => (
                          <div key={label} className="flex items-center justify-between gap-4 text-xs">
                            <dt className="text-[color:var(--text-secondary)]">{label}</dt>
                            <dd className="font-extrabold text-[color:var(--text-primary)]">{value}</dd>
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
