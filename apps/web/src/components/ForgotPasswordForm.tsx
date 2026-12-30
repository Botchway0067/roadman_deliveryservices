"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Loader2, Mail } from "lucide-react";
import type { AxiosError } from "axios";
import { api } from "@/lib/api";
import { BrandMark } from "@/components/BrandMark";

type ForgotResponse = { message: string; dev_token?: string | null };

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ForgotResponse | null>(null);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { data } = await api.post<ForgotResponse>("/auth/password/forgot", {
        email: email.trim().toLowerCase(),
      });
      setResult(data);
    } catch (err) {
      const apiError = err as AxiosError<{ detail?: string }>;
      setError(
        apiError.response?.status === 429
          ? "Too many reset requests. Please wait a few minutes and try again."
          : apiError.response?.data?.detail ?? "We couldn't send a reset email right now. Please try again.",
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
            <span className="auth-story-kicker">Account recovery</span>
            <h2>Get back to your orders.</h2>
            <p>Enter the email address linked to your RoadMan account and we will send a secure link to choose a new password.</p>
          </div>
        </section>

        <section className="auth-form-panel" aria-labelledby="forgot-title">
          <Link href="/" prefetch={false} className="auth-brand auth-mobile-brand">
            <span className="customer-brand-mark"><BrandMark /></span>
            <span><strong>RoadMan</strong><small>Local delivery</small></span>
          </Link>
          <span className="workspace-role-pill">Reset password</span>
          <h1 id="forgot-title">Forgot your password?</h1>
          <p className="auth-form-intro">We will email you a single-use link that expires in 30 minutes.</p>

          {error && <div className="error-banner" role="alert"><AlertCircle size={17} />{error}</div>}

          {result ? (
            <div className="stack">
              <div className="success-banner" role="status">
                <CheckCircle2 size={17} /> {result.message}
              </div>
              {result.dev_token ? (
                <p className="text-xs text-[color:var(--text-secondary)]">
                  Local test link:{" "}
                  <Link href={`/reset-password?token=${encodeURIComponent(result.dev_token)}`} className="font-bold text-[color:var(--roadman-green)] underline">
                    continue to reset password
                  </Link>
                </p>
              ) : null}
              <p className="auth-switch">Check your inbox and spam folder, then <Link href="/login">return to log in</Link>.</p>
            </div>
          ) : (
            <form onSubmit={onSubmit}>
              <label className="auth-field" htmlFor="forgot-email">
                <span className="auth-field-label">Email address</span>
                <span className="auth-input-wrap">
                  <Mail size={17} className="auth-input-icon" aria-hidden="true" />
                  <input
                    id="forgot-email"
                    className="auth-input"
                    type="email"
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="name@example.com"
                  />
                </span>
              </label>
              <button type="submit" disabled={loading} className="roadman-btn-primary auth-submit">
                {loading ? <><Loader2 size={17} className="animate-spin" /> Sending…</> : <>Send reset link <ArrowRight size={17} /></>}
              </button>
            </form>
          )}

          <p className="auth-switch"><Link href="/login"><ArrowLeft size={14} className="inline" /> Back to login</Link></p>
        </section>
      </div>
    </main>
  );
}
