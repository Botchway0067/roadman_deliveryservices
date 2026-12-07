"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { AxiosError } from "axios";
import { X, Mail, Lock, User, Loader2, ArrowRight, ShoppingBag } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { getRoleHome } from "@/lib/roles";

type Props = {
  open: boolean;
  onClose: () => void;
  intent: string; // e.g. "checkout", "orders", "account"
};

export function AuthWall({ open, onClose, intent }: Props) {
  const router = useRouter();
  const { login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("register");
  const [form, setForm] = useState({ email: "", password: "", full_name: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  if (!open) return null;

  const reset = () => {
    setForm({ email: "", password: "", full_name: "" });
    setError(null);
    setLoading(false);
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "login") {
        const user = await login(form.email.trim().toLowerCase(), form.password);
        reset();
        onClose();
        router.push(intent === "checkout" && user.role === "customer" ? "/checkout" : getRoleHome(user.role));
      } else {
        if (form.full_name.trim().length < 2) {
          setError("Please enter your full name.");
          setLoading(false);
          return;
        }
        if (form.password.length < 8) {
          setError("Password must be at least 8 characters.");
          setLoading(false);
          return;
        }
        await register({
          email: form.email.trim().toLowerCase(),
          full_name: form.full_name.trim(),
          password: form.password,
          role: "customer",
        });
        reset();
        onClose();
        router.push(intent === "checkout" ? "/checkout" : "/");
      }
    } catch (err) {
      const apiError = err as AxiosError<{ detail?: string | { msg?: string }[] }>;
      const detail = apiError.response?.data?.detail;
      setError(
        typeof detail === "string"
          ? detail
          : Array.isArray(detail)
          ? detail[0]?.msg ?? "Something went wrong"
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-black/40 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-wall-title"
        className="w-full max-w-md bg-white rounded-none p-8 shadow-2xl relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-none flex items-center justify-center text-[color:var(--text-muted)] hover:bg-[color:var(--bg-soft)] transition"
          aria-label="Close"
        >
          <X size={18} />
        </button>

        <div className="w-12 h-12 rounded-none bg-[color:var(--bg-soft)] flex items-center justify-center text-[color:var(--roadman-green)] mb-4">
          <ShoppingBag size={22} />
        </div>

        <h2 id="auth-wall-title" className="text-xl font-extrabold tracking-tight mb-1">
          {mode === "login" ? "Welcome back" : "One last step"}
        </h2>
        <p className="text-sm text-[color:var(--text-secondary)] mb-6">
          {mode === "login"
            ? "Log in to complete your order."
            : "Create an account to place your order — it takes 20 seconds."}
        </p>

        {error && (
          <div className="mb-4 px-4 py-3 rounded-none bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          {mode === "register" && (
            <label className="block">
              <span className="text-xs font-semibold text-[color:var(--text-secondary)] mb-1.5 block">
                Full name
              </span>
              <div className="relative">
                <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[color:var(--text-muted)]" />
                <input
                  type="text"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  placeholder="Maya Mensah"
                  className="w-full pl-10 pr-4 py-3 rounded-none border border-[color:var(--border-subtle)] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[color:var(--roadman-green)]"
                />
              </div>
            </label>
          )}

          <label className="block">
            <span className="text-xs font-semibold text-[color:var(--text-secondary)] mb-1.5 block">
              Email
            </span>
            <div className="relative">
              <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[color:var(--text-muted)]" />
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="you@example.com"
                className="w-full pl-10 pr-4 py-3 rounded-none border border-[color:var(--border-subtle)] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[color:var(--roadman-green)]"
              />
            </div>
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-[color:var(--text-secondary)] mb-1.5 block">
              Password
            </span>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[color:var(--text-muted)]" />
              <input
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="At least 8 characters"
                className="w-full pl-10 pr-4 py-3 rounded-none border border-[color:var(--border-subtle)] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[color:var(--roadman-green)]"
              />
            </div>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="roadman-btn-primary py-3.5 mt-2 flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 size={18} className="animate-spin" /> Please wait…
              </>
            ) : (
              <>
                {mode === "login" ? "Log in" : "Create account"} <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>

        <p className="text-center text-sm text-[color:var(--text-secondary)] mt-5">
          {mode === "login" ? (
            <>
              New here?{" "}
              <button
                type="button"
                onClick={() => { setMode("register"); setError(null); }}
                className="font-bold text-[color:var(--roadman-green)] hover:underline"
              >
                Create an account
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => { setMode("login"); setError(null); }}
                className="font-bold text-[color:var(--roadman-green)] hover:underline"
              >
                Log in
              </button>
            </>
          )}
        </p>
      </div>
    </div>
  );
}