"use client";

import Link from "next/link";
import { ArrowLeft, LogOut, Mail, ShieldCheck, User } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { RoleGuard } from "@/components/RoleGuard";
import { useAuth } from "@/lib/auth-context";

export default function AccountPage() {
  return (
    <RoleGuard role="customer">
      <CustomerShell>
        <AccountContent />
      </CustomerShell>
    </RoleGuard>
  );
}

function AccountContent() {
  const { user, logout } = useAuth();

  return (
    <section className="customer-page max-w-2xl mx-auto">
      <Link href="/" className="home-text-link mb-6"><ArrowLeft size={15} /> Back to home</Link>
      <div className="roadman-card p-6 sm:p-8">
        <span className="home-kicker">Customer account</span>
        <h1 className="text-3xl font-extrabold tracking-tight mt-2 mb-7">Your account</h1>

        <div className="stack">
          {[
            { label: "Full name", value: user?.full_name || "Not set", icon: User },
            { label: "Email", value: user?.email || "Not set", icon: Mail },
            { label: "Account type", value: "Customer", icon: ShieldCheck },
          ].map((detail) => {
            const Icon = detail.icon;
            return (
              <div key={detail.label} className="flex items-center gap-4 p-4 rounded-2xl bg-[color:var(--bg-soft)]">
                <span className="w-11 h-11 shrink-0 rounded-xl bg-white grid place-items-center text-[color:var(--roadman-green)]">
                  <Icon size={20} />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-[0.09em] text-[color:var(--text-muted)]">{detail.label}</p>
                  <p className="text-sm font-bold break-words">{detail.value}</p>
                </div>
              </div>
            );
          })}
        </div>

        <Link href="/orders" className="roadman-btn-primary w-full py-3.5 text-sm mt-7">View my orders</Link>
        <button
          type="button"
          onClick={logout}
          className="mt-3 w-full py-3 rounded-full border border-red-200 text-red-600 text-sm font-bold hover:bg-red-50 transition flex items-center justify-center gap-2"
        >
          <LogOut size={16} /> Log out
        </button>
      </div>
    </section>
  );
}
