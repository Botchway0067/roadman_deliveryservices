"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, LockKeyhole } from "lucide-react";
import type { AxiosError } from "axios";
import { api } from "@/lib/api";
import { BrandMark } from "@/components/BrandMark";

export function ResetPasswordForm({ token }: { token?: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!token) {
      setError("This reset link is missing its token. Request a new link to continue.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters for your new password.");
      return;
    }
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      await api.post("/auth/password/reset", { token, new_password: password });
      setDone(true);
    } catch (err) {
      const apiError = err as AxiosError<{ detail?: string | { msg?: string }[] }>;
      const detail = apiError.response?.data?.detail;
      setError(
        typeof detail === "string"
          ? detail
          : apiError.response?.status === 429
            ? "Too many attempts. Please wait a few minutes and try again."
            : "We couldn't reset your password right now. Request a new link and try again.",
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
            <span className="auth-story-kicker">Account security</span>
            <h2>Choose a new password.</h2>
            <p>Your reset link works once and expires after 30 minutes. Pick a password you do not use on other sites.</p>
          </div>
        </section>

        <section className="auth-form-panel" aria-labelledby="reset-title">
          <Link href="/" prefetch={false} className="auth-brand auth-mobile-brand">
            <span className="customer-brand-mark"><BrandMark /></span>
            <span><strong>RoadMan</strong><small>Local delivery</small></span>
          </Link>
          <span className="workspace-role-pill">New password</span>
          <h1 id="reset-title">Reset your password</h1>
          <p className="auth-form-intro">Enter and confirm your new password below.</p>

          {error && <div className="error-banner" role="alert"><AlertCircle size={17} />{error}</div>}

          {done ? (
            <div className="stack">
              <div className="success-banner" role="status">
                <CheckCircle2 size={17} /> Password updated. You can now log in with your new password.
              </div>
              <Link href="/login" className="roadman-btn-primary auth-submit">Go to login <ArrowRight size={17} /></Link>
            </div>
          ) : (
            <form onSubmit={onSubmit}>
              <label className="auth-field" htmlFor="reset-password">
                <span className="auth-field-label">New password</span>
                <span className="auth-input-wrap has-action">
                  <LockKeyhole size={17} className="auth-input-icon" aria-hidden="true" />
                  <input
                    id="reset-password"
                    className="auth-input"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="At least 8 characters"
                  />
                  <button
                    type="button"
                    className="auth-input-action"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
              </label>
              <label className="auth-field" htmlFor="reset-confirm">
                <span className="auth-field-label">Confirm new password</span>
                <span className="auth-input-wrap">
                  <LockKeyhole size={17} className="auth-input-icon" aria-hidden="true" />
                  <input
                    id="reset-confirm"
                    className="auth-input"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                    placeholder="Repeat your new password"
                  />
                </span>
              </label>
              <button type="submit" disabled={loading} className="roadman-btn-primary auth-submit">
                {loading ? <><Loader2 size={17} className="animate-spin" /> Updating…</> : <>Update password <ArrowRight size={17} /></>}
              </button>
            </form>
          )}

          <p className="auth-switch"><Link href="/forgot-password">Request a new reset link</Link></p>
        </section>
      </div>
    </main>
  );
}
