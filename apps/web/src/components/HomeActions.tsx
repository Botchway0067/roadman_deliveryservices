"use client";

import { ArrowRight } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { getRoleHome, ROLE_LABEL } from "@/lib/roles";

export function HomeActions() {
  const { user } = useAuth();
  const role = user?.role;
  const href = role === undefined
    ? "/register"
    : role === "customer"
      ? "/orders"
      : role === "vendor" || role === "rider"
        ? getRoleHome(role)
        : null;
  const label = role === undefined
    ? "Create an account"
    : role === "customer"
      ? "Track my orders"
      : role === "vendor" || role === "rider"
        ? `${ROLE_LABEL[role]} workspace`
        : null;

  return (
    <div className="home-hero-actions">
      <a href="/order" className="roadman-btn-primary px-7 py-3.5 text-sm">
        Explore marketplace <ArrowRight size={17} />
      </a>
      {href && label ? <a href={href} className="home-secondary-button">{label}</a> : null}
    </div>
  );
}
