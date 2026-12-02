"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { getRoleHome, type Role } from "@/lib/roles";

export function RoleGuard({ role, children }: { role: Role; children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    } else if (user.role !== role) {
      router.replace(getRoleHome(user.role));
    }
  }, [loading, pathname, role, router, user]);

  if (loading) {
    return (
      <main className="min-h-screen grid place-items-center px-6">
        <div className="flex items-center gap-3 text-sm font-semibold text-[color:var(--text-secondary)]">
          <Loader2 size={20} className="animate-spin" /> Checking your session…
        </div>
      </main>
    );
  }

  if (!user || user.role !== role) {
    return (
      <main className="min-h-screen grid place-items-center px-6">
        <div className="flex items-center gap-3 text-sm font-semibold text-[color:var(--text-secondary)]">
          <Loader2 size={20} className="animate-spin" /> Opening your workspace…
        </div>
      </main>
    );
  }

  return children;
}
