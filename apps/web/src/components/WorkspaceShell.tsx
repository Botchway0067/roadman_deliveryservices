"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bike,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Route,
  Package,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Store,
  Users,
  WalletCards,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { ROLE_HOME, ROLE_LABEL, type Role } from "@/lib/roles";
import { ThemeToggle } from "@/components/ThemeToggle";

type WorkspaceRole = Exclude<Role, "customer">;

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

type WorkspaceConfig = {
  title: string;
  description: string;
  icon: LucideIcon;
  nav: NavItem[];
};

const CONFIG: Record<WorkspaceRole, WorkspaceConfig> = {
  vendor: {
    title: "Vendor workspace",
    description: "Catalog, orders and store performance",
    icon: Store,
    nav: [
      { href: "/vendor", label: "Overview", icon: LayoutDashboard },
      { href: "/vendor/menu", label: "Catalog", icon: Package },
    ],
  },
  rider: {
    title: "Rider workspace",
    description: "Jobs, deliveries and earnings",
    icon: Bike,
    nav: [
      { href: "/rider", label: "Dashboard", icon: LayoutDashboard },
      { href: "/rider?view=jobs", label: "Find jobs", icon: ClipboardList },
      { href: "/rider?view=earnings", label: "Earnings", icon: WalletCards },
    ],
  },
  admin: {
    title: "Admin console",
    description: "Platform operations and control",
    icon: ShieldCheck,
    nav: [
      { href: "/admin", label: "Overview", icon: LayoutDashboard },
      { href: "/admin/users", label: "Users", icon: Users },
      { href: "/admin/vendors", label: "Vendors", icon: Store },
      { href: "/admin/verification", label: "Verification", icon: ShieldCheck },
      { href: "/admin/orders", label: "Orders", icon: ReceiptText },
      { href: "/admin/delivery", label: "Delivery operations", icon: Route },
    ],
  },
};

function isActive(pathname: string, href: string, currentView: string | null) {
  const [path, query = ""] = href.split("?");
  const isRoleHome = path === ROLE_HOME.vendor || path === ROLE_HOME.rider || path === ROLE_HOME.admin;

  if (isRoleHome) {
    if (pathname !== path) return false;
    const targetView = new URLSearchParams(query).get("view");
    const activeView = currentView ?? "dashboard";
    return targetView ? activeView === targetView : activeView === "dashboard";
  }

  return pathname === path || pathname.startsWith(`${path}/`);
}

export function WorkspaceShell({
  role,
  children,
}: {
  role: WorkspaceRole;
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<div className="workspace-shell" data-role={role}><main className="workspace-loading-screen">Loading workspace…</main></div>}>
      <WorkspaceShellContent role={role}>{children}</WorkspaceShellContent>
    </Suspense>
  );
}

function WorkspaceShellContent({ role, children }: { role: WorkspaceRole; children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentView = searchParams.get("view");
  const { user, logout } = useAuth();
  const config = CONFIG[role];
  const RoleIcon = config.icon;

  const pendingVerificationQuery = useQuery({
    queryKey: ["admin", "verification", "pending-count"],
    queryFn: async () => {
      const { data } = await api.get<{ id: string }[]>("/admin/verification?status=pending");
      return data;
    },
    enabled: role === "admin" && user?.role === "admin",
    refetchInterval: 60_000,
  });
  const pendingVerificationCount = role === "admin" ? pendingVerificationQuery.data?.length ?? 0 : 0;
  const badgeFor = (href: string) =>
    href === "/admin/verification" && pendingVerificationCount > 0 ? pendingVerificationCount : null;

  return (
    <div className="workspace-shell" data-role={role}>
      <a href="#workspace-content" className="skip-link">Skip to content</a>
      <aside className="workspace-sidebar">
        <Link href={ROLE_HOME[role]} className="workspace-brand">
          <span className="workspace-brand-mark"><RoleIcon size={23} /></span>
          <span>
            <strong>RoadMan</strong>
            <small>{config.title}</small>
          </span>
        </Link>

        <div className="workspace-role-label">
          <span className="status-dot" />
          {ROLE_LABEL[role]} access
        </div>

        <nav className="workspace-nav" aria-label={`${ROLE_LABEL[role]} navigation`}>
          {config.nav.map((item) => {
            const Icon = item.icon;
            const badge = badgeFor(item.href);
            return (
              <Link key={item.label} href={item.href} className={isActive(pathname, item.href, currentView) ? "active" : ""} aria-current={isActive(pathname, item.href, currentView) ? "page" : undefined}>
                <Icon size={19} />
                <span className="workspace-nav-label">{item.label}</span>
                {badge !== null ? (
                  <span className="workspace-nav-badge" aria-label={`${badge} pending document${badge === 1 ? "" : "s"}`}>
                    {badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="workspace-sidebar-footer">
          <Link href="/" prefetch={false}><ShoppingBag size={18} /> View storefront</Link>
          <button type="button" onClick={logout}><LogOut size={18} /> Log out</button>
        </div>
      </aside>

      <div className="workspace-frame">
        <header className="workspace-topbar">
          <Link href={ROLE_HOME[role]} className="workspace-mobile-brand">
            <span className="workspace-brand-mark"><RoleIcon size={20} /></span>
            <span><strong>RoadMan</strong><small>{config.title}</small></span>
          </Link>
          <div className="workspace-topbar-context">
            <span className="workspace-role-pill">{ROLE_LABEL[role]}</span>
            <span>{config.description}</span>
          </div>
          <div className="workspace-user">
            <ThemeToggle />
            <span className="workspace-avatar">{user?.full_name?.charAt(0).toUpperCase() || "R"}</span>
            <span className="workspace-user-copy">
              <strong>{user?.full_name || user?.email}</strong>
              <small>{user?.email}</small>
            </span>
            <button type="button" onClick={logout} aria-label="Log out"><LogOut size={18} /></button>
          </div>
        </header>

        <main id="workspace-content" className="workspace-content">{children}</main>
      </div>

      <nav className="workspace-mobile-nav" aria-label={`${ROLE_LABEL[role]} mobile navigation`}>
        {config.nav.map((item) => {
          const Icon = item.icon;
          const badge = badgeFor(item.href);
          return (
            <Link key={item.label} href={item.href} className={isActive(pathname, item.href, currentView) ? "active" : ""} aria-current={isActive(pathname, item.href, currentView) ? "page" : undefined}>
              <Icon size={20} />
              <span className="workspace-nav-label">{item.label}</span>
              {badge !== null ? <span className="workspace-nav-badge">{badge}</span> : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
