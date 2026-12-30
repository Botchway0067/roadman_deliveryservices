"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle, ArrowRight, Bike, Eye, EyeOff, Loader2, LockKeyhole, Mail, ShoppingBag, Store } from "lucide-react";
import type { AxiosError } from "axios";
import { useAuth } from "@/lib/auth-context";
import { getRoleHome, isSafeRolePath } from "@/lib/roles";
import { BrandMark } from "@/components/BrandMark";

export function LoginForm({ next }: { next?: string }) {
  const router = useRouter();
  const { login } = useAuth();
  const [form, setForm] = useState({ email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const user = await login(form.email.trim().toLowerCase(), form.password);
      const destination = next && isSafeRolePath(next, user.role) ? next : getRoleHome(user.role);
      router.replace(destination);
      router.refresh();
    } catch (err) {
      const apiError = err as AxiosError<{ detail?: string }>;
      setError(
        apiError.response?.status === 429
          ? "Too many attempts. Please wait a few minutes and try again."
          : apiError.response?.status === 401
            ? "The email or password is incorrect. Check your details and try again."
            : apiError.response?.data?.detail ?? "We couldn't log you in right now. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-layout">
      <div className="auth-wrap">
        <section className="auth-story" aria-label="About RoadMan">
          <Link href="/" prefetch={false} className="auth-brand">
            <span className="customer-brand-mark"><BrandMark /></span>
            <span><strong>RoadMan</strong><small>Local delivery</small></span>
          </Link>
          <div className="auth-story-copy">
            <span className="auth-story-kicker">Your local marketplace</span>
            <h2>More ways to get what you need.</h2>
            <p>Food, health essentials, everyday goods and auto care—with clear updates from order to doorstep.</p>
            <div className="auth-role-list">
              <div className="auth-role-item"><ShoppingBag size={18} /><span><b>Customers</b> shop and track local orders.</span></div>
              <div className="auth-role-item"><Store size={18} /><span><b>Vendors</b> manage listings and fulfilment.</span></div>
              <div className="auth-role-item"><Bike size={18} /><span><b>Riders</b> find jobs and track earnings.</span></div>
            </div>
          </div>
          <p className="auth-story-note"><LockKeyhole size={14} /> Your account opens the workspace matched to your role.</p>
        </section>

        <section className="auth-form-panel" aria-labelledby="login-title">
          <Link href="/" prefetch={false} className="auth-brand auth-mobile-brand">
            <span className="customer-brand-mark"><BrandMark /></span>
            <span><strong>RoadMan</strong><small>Local delivery</small></span>
          </Link>
          <span className="workspace-role-pill">Welcome back</span>
          <h1 id="login-title">Log in to RoadMan</h1>
          <p className="auth-form-intro">Enter your account details to continue to your orders or workspace.</p>
          {error && <div className="error-banner" role="alert"><AlertCircle size={17} />{error}</div>}
          <form onSubmit={onSubmit}>
            <label className="auth-field" htmlFor="login-email">
              <span className="auth-field-label">Email address</span>
              <span className="auth-input-wrap">
                <Mail size={17} className="auth-input-icon" aria-hidden="true" />
                <input id="login-email" className="auth-input" type="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="name@example.com" />
              </span>
            </label>
            <label className="auth-field" htmlFor="login-password">
              <span className="auth-field-label">Password</span>
              <span className="auth-input-wrap has-action">
                <LockKeyhole size={17} className="auth-input-icon" aria-hidden="true" />
                <input id="login-password" className="auth-input" type={showPassword ? "text" : "password"} autoComplete="current-password" required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="Enter your password" />
                <button type="button" className="auth-input-action" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>
            <button type="submit" disabled={loading} className="roadman-btn-primary auth-submit">
              {loading ? <><Loader2 size={17} className="animate-spin" /> Logging in…</> : <>Log in <ArrowRight size={17} /></>}
            </button>
          </form>
          <p className="auth-switch"><Link href="/forgot-password">Forgot your password?</Link></p>
          <p className="auth-switch">New to RoadMan? <Link href="/register">Create an account</Link></p>
          <div className="auth-partner-links">
            <Link href="/register?role=vendor"><Store size={14} /> Join as a vendor</Link>
            <Link href="/register?role=rider"><Bike size={14} /> Join as a rider</Link>
          </div>
          <p className="auth-trust-note"><LockKeyhole size={12} /> Secure access for customers, vendors and riders</p>
        </section>
      </div>
    </main>
  );
}
