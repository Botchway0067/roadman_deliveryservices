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
      <Link href="/" className="home-text-link mb-6"><ArrowLeft size={15} /> Back to home</Link>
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
              <div key={detail.label} className="flex items-center gap-4 p-4 rounded-none bg-[color:var(--bg-soft)]">
                <span className="w-11 h-11 shrink-0 rounded-none bg-white grid place-items-center text-[color:var(--roadman-green)]">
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

        <PhoneVerification profile={profile} />

        <Link href="/orders" className="roadman-btn-primary w-full py-3.5 text-sm mt-7">View my orders</Link>
        <button
          type="button"
          onClick={logout}
          className="mt-3 w-full py-3 rounded-none border border-red-200 text-red-600 text-sm font-bold hover:bg-red-50 transition flex items-center justify-center gap-2"
        >
          <LogOut size={16} /> Log out
        </button>
      </div>
    </section>
  );
}

function PhoneVerification({ profile }: { profile?: Profile }) {
  const queryClient = useQueryClient();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
  };

  const savePhone = useMutation({
    mutationFn: async () => {
      const { data } = await api.patch<Profile>("/auth/phone", { phone });
      return data;
    },
    onSuccess: async () => {
      setNotice({ type: "success", message: "Phone number saved. Send yourself a code to verify it." });
      await refresh();
    },
    onError: (error) => setNotice({ type: "error", message: errorMessage(error) }),
  });

  const sendCode = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<{ message: string; dev_code?: string | null }>("/auth/phone/send-otp");
      return data;
    },
    onSuccess: (data) => {
      setSent(true);
      setDevCode(data.dev_code ?? null);
      setNotice({ type: "success", message: "Code sent. It expires in 10 minutes." });
    },
    onError: (error) => setNotice({ type: "error", message: errorMessage(error) }),
  });

  const verifyCode = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<Profile>("/auth/phone/verify-otp", { code });
      return data;
    },
    onSuccess: async () => {
      setSent(false);
      setCode("");
      setNotice({ type: "success", message: "Phone verified. You can now place orders." });
      await refresh();
    },
    onError: (error) => setNotice({ type: "error", message: errorMessage(error) }),
  });

  if (profile?.phone_verified) {
    return (
      <div className="mt-7 p-4 rounded-none border border-emerald-100 bg-emerald-50">
        <p className="text-sm font-bold text-emerald-800 flex items-center gap-2">
          <BadgeCheck size={16} /> Phone verified
        </p>
        <p className="text-xs text-emerald-700 mt-1">{profile.phone}</p>
      </div>
    );
  }

  return (
    <div className="mt-7 p-5 rounded-none border border-amber-200 bg-amber-50">
      <p className="text-sm font-bold text-amber-900 flex items-center gap-2">
        <Smartphone size={16} /> Verify your phone number
      </p>
      <p className="text-xs text-amber-800 mt-1">
        A verified phone is required before placing an order. This keeps fake accounts and
        fraudulent cash orders off the platform.
      </p>

      {notice ? (
        <p className={`text-xs font-bold mt-3 ${notice.type === "success" ? "text-emerald-700" : "text-red-600"}`}>
          {notice.message}
        </p>
      ) : null}
      {devCode ? (
        <p className="text-xs font-mono mt-2 text-amber-900">Dev code: {devCode}</p>
      ) : null}

      <div className="flex flex-col sm:flex-row gap-2 mt-4">
        <input
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          inputMode="tel"
          placeholder={profile?.phone || "024 123 4567"}
          className="flex-1 rounded-none border border-amber-200 bg-white px-3 py-2.5 text-sm"
        />
        <button
          type="button"
          disabled={!phone.trim() || savePhone.isPending}
          onClick={() => savePhone.mutate()}
          className="px-4 py-2.5 rounded-none bg-amber-900 text-white text-xs font-black uppercase tracking-wide disabled:opacity-50"
        >
          {savePhone.isPending ? "Saving…" : "Save number"}
        </button>
      </div>

      {profile?.phone ? (
        <div className="mt-3 flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            disabled={sendCode.isPending}
            onClick={() => sendCode.mutate()}
            className="px-4 py-2.5 rounded-none bg-white border border-amber-300 text-amber-900 text-xs font-black uppercase tracking-wide disabled:opacity-50"
          >
            {sendCode.isPending ? "Sending…" : sent ? "Resend code" : "Send code"}
          </button>
          {sent ? (
            <>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                placeholder="6-digit code"
                className="flex-1 rounded-none border border-amber-200 bg-white px-3 py-2.5 text-sm tracking-[0.3em]"
              />
              <button
                type="button"
                disabled={code.length !== 6 || verifyCode.isPending}
                onClick={() => verifyCode.mutate()}
                className="px-4 py-2.5 rounded-none bg-[color:var(--roadman-green)] text-white text-xs font-black uppercase tracking-wide disabled:opacity-50"
              >
                {verifyCode.isPending ? "Checking…" : "Verify"}
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
