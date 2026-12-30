"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BadgeCheck, LogOut, Mail, Smartphone, User } from "lucide-react";
import { CustomerShell } from "@/components/CustomerShell";
import { RoleGuard } from "@/components/RoleGuard";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { errorMessage } from "@/lib/workspace";
import type { User as Profile } from "@/lib/roles";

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
  const { logout } = useAuth();
  const profileQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const { data } = await api.get<Profile>("/auth/me");
      return data;
    },
  });
  const profile = profileQuery.data;

  return (
    <section className="customer-page max-w-2xl mx-auto">
      <Link href="/" prefetch={false} className="home-text-link mb-6"><ArrowLeft size={15} /> Back to home</Link>
      <div className="roadman-card p-6 sm:p-8">
        <span className="home-kicker">Customer account</span>
        <h1 className="text-3xl font-extrabold tracking-tight mt-2 mb-7">Your account</h1>

        <div className="stack">
          {[
            { label: "Full name", value: profile?.full_name || "Not set", icon: User },
            { label: "Email", value: profile?.email || "Not set", icon: Mail },
            { label: "Phone", value: profile?.phone || "Not added", icon: Smartphone },
            { label: "Account type", value: "Customer", icon: BadgeCheck },
          ].map((detail) => {
            const Icon = detail.icon;
            return (
              <div key={detail.label} className="flex items-center gap-4 p-4 rounded-2xl bg-[color:var(--bg-soft)]">
                <span className="w-11 h-11 shrink-0 rounded-xl bg-[color:var(--bg-card)] grid place-items-center text-[color:var(--roadman-green)]">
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

        <EmailVerification profile={profile} />

        <Link href="/orders" className="roadman-btn-primary w-full py-3.5 text-sm mt-7">View my orders</Link>
        <button
          type="button"
          onClick={logout}
          className="mt-3 w-full py-3 rounded-full border border-[color:var(--roadman-red)] text-[color:var(--roadman-red)] text-sm font-bold hover:bg-[color:var(--roadman-red-soft)] transition flex items-center justify-center gap-2"
        >
          <LogOut size={16} /> Log out
        </button>
      </div>
    </section>
  );
}

function EmailVerification({ profile }: { profile?: Profile }) {
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
  };

  const sendCode = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<{ message: string; dev_code?: string | null }>("/auth/email/send-otp");
      return data;
    },
    onSuccess: (data) => {
      setSent(true);
      setDevCode(data.dev_code ?? null);
      setNotice({
        type: "success",
        message: `Code sent to ${profile?.email ?? "your email"}. It expires in 10 minutes.`,
      });
    },
    onError: (error) => setNotice({ type: "error", message: errorMessage(error) }),
  });

  const verifyCode = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<Profile>("/auth/email/verify-otp", { code });
      return data;
    },
    onSuccess: async () => {
      setSent(false);
      setCode("");
      setDevCode(null);
      setNotice({ type: "success", message: "Email verified. You can now place orders." });
      await refresh();
    },
    onError: (error) => setNotice({ type: "error", message: errorMessage(error) }),
  });

  if (profile?.email_verified) {
    return (
      <div className="mt-7 p-4 rounded-2xl border border-[color:var(--roadman-green)] bg-[color:var(--roadman-green-soft)]">
        <p className="text-sm font-bold text-[color:var(--roadman-green)] flex items-center gap-2">
          <BadgeCheck size={16} /> Email verified
        </p>
        <p className="text-xs text-[color:var(--text-secondary)] mt-1">{profile.email}</p>
      </div>
    );
  }

  return (
    <div className="mt-7 p-5 rounded-2xl border border-[color:var(--roadman-amber)] bg-[color:var(--roadman-amber-soft)]">
      <p className="text-sm font-bold text-[color:var(--roadman-amber)] flex items-center gap-2">
        <Mail size={16} /> Verify your email address
      </p>
      <p className="text-xs text-[color:var(--text-secondary)] mt-1">
        A verified email is required before placing an order. We will send a 6-digit code to{" "}
        <strong className="text-[color:var(--text-primary)]">{profile?.email || "your email"}</strong>.
      </p>

      {notice ? (
        <p className={`text-xs font-bold mt-3 ${notice.type === "success" ? "text-[color:var(--roadman-green)]" : "text-[color:var(--roadman-red)]"}`}>
          {notice.message}
        </p>
      ) : null}
      {devCode ? (
        <p className="text-xs font-mono mt-2 text-[color:var(--roadman-amber)]">Dev code: {devCode}</p>
      ) : null}

      <div className="mt-4 flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          disabled={sendCode.isPending || !profile?.email}
          onClick={() => sendCode.mutate()}
          className="px-4 py-2.5 rounded-xl bg-[color:var(--bg-card)] border border-[color:var(--border-strong)] text-[color:var(--text-primary)] text-xs font-black uppercase tracking-wide disabled:opacity-50"
        >
          {sendCode.isPending ? "Sending…" : sent ? "Resend code" : "Send code"}
        </button>
        {sent ? (
          <>
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="6-digit code"
              className="flex-1 rounded-xl border border-[color:var(--border-strong)] bg-[color:var(--bg-card)] px-3 py-2.5 text-sm tracking-[0.3em] text-[color:var(--text-primary)]"
            />
            <button
              type="button"
              disabled={code.length !== 6 || verifyCode.isPending}
              onClick={() => verifyCode.mutate()}
              className="px-4 py-2.5 rounded-xl bg-[color:var(--roadman-green)] text-white text-xs font-black uppercase tracking-wide disabled:opacity-50"
            >
              {verifyCode.isPending ? "Checking…" : "Verify"}
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
