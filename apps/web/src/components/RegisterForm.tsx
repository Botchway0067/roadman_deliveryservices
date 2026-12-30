"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle, ArrowRight, Bike, Check, Eye, EyeOff, Info, Loader2, LockKeyhole, Mail, Phone, ShoppingBag, Store, User } from "lucide-react";
import type { AxiosError } from "axios";
import { useAuth } from "@/lib/auth-context";
import { VENDOR_CATEGORIES, type VendorCategory } from "@/lib/marketplace";
import { getRoleHome, type Role } from "@/lib/roles";
import { BrandMark } from "@/components/BrandMark";

type SignupRole = Exclude<Role, "admin">;
type FieldErrors = Partial<Record<"full_name" | "business_name" | "email" | "phone" | "password", string>>;

const ROLE_OPTIONS = [
  { role: "customer" as const, label: "Shop locally", icon: ShoppingBag },
  { role: "vendor" as const, label: "Sell locally", icon: Store },
  { role: "rider" as const, label: "Deliver orders", icon: Bike },
];

const ROLE_COPY: Record<SignupRole, string> = {
  customer: "Order from local food, pharmacy, retail and auto-care vendors, then follow every update.",
  vendor: "Create your storefront, list products or services and manage incoming orders.",
  rider: "Set your availability, accept nearby delivery jobs and track your earnings.",
};

function passwordStrength(password: string): { level: number; label: string } {
  if (!password) return { level: 0, label: "Not set" };
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^a-zA-Z0-9]/.test(password)) score += 1;
  const labels = ["Very weak", "Weak", "Fair", "Good", "Strong"];
  return { level: score, label: labels[score] };
}

export function RegisterForm({ initialRole }: { initialRole: SignupRole }) {
  const router = useRouter();
  const { register } = useAuth();
  const [role, setRole] = useState<SignupRole>(initialRole);
  const [vendorCategory, setVendorCategory] = useState<VendorCategory>("food");
  const [form, setForm] = useState({ full_name: "", email: "", password: "", phone: "", business_name: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const strength = passwordStrength(form.password);

  const clearFieldError = (field: keyof FieldErrors) => {
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  };

  const updateField = (field: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    clearFieldError(field);
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const errors: FieldErrors = {};
    if (form.full_name.trim().length < 2) errors.full_name = "Enter your first and last name.";
    if (role === "vendor" && form.business_name.trim().length < 2) errors.business_name = "Enter the name customers will recognise.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = "Enter a complete email address, such as name@example.com.";
    if ((role === "vendor" || role === "rider") && form.phone.replace(/\D/g, "").length < 9) errors.phone = "Enter a valid phone number, such as 024 123 4567.";
    if (form.password.length < 8) errors.password = "Use at least 8 characters. A longer, mixed password is safer.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    try {
      const user = await register({
        email: form.email.trim().toLowerCase(),
        full_name: form.full_name.trim(),
        password: form.password,
        phone: form.phone.trim() || undefined,
        role,
        business_name: role === "vendor" ? form.business_name.trim() : undefined,
        vendor_category: role === "vendor" ? vendorCategory : undefined,
      });
      router.replace(getRoleHome(user.role));
      router.refresh();
    } catch (err) {
      const apiError = err as AxiosError<{ detail?: string | { loc?: string[]; msg?: string }[] }>;
      const detail = apiError.response?.data?.detail;
      if (apiError.response?.status === 429) {
        setError("Too many sign-up attempts. Please wait a few minutes and try again.");
      } else if (apiError.response?.status === 400 && typeof detail === "string" && /email/i.test(detail)) {
        setFieldErrors((current) => ({ ...current, email: "An account with this email already exists. Try logging in instead." }));
      } else {
        setError(typeof detail === "string" ? detail : Array.isArray(detail) ? detail[0]?.msg ?? "Registration failed." : "Registration failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const selectRole = (nextRole: SignupRole) => {
    setRole(nextRole);
    setError(null);
    setFieldErrors({});
  };

  return (
    <main className="auth-layout">
      <div className="auth-wrap auth-wrap-register">
        <section className="auth-story" aria-label="About RoadMan">
          <Link href="/" prefetch={false} className="auth-brand">
            <span className="customer-brand-mark"><BrandMark /></span>
            <span><strong>RoadMan</strong><small>Local delivery</small></span>
          </Link>
          <div className="auth-story-copy">
            <span className="auth-story-kicker">Built for local life</span>
            <h2>One marketplace.<br />Your own space.</h2>
            <p>Whether you are shopping, growing a business or delivering orders, RoadMan gives you the tools for your part of the journey.</p>
            <div className="auth-role-list">
              <div className="auth-role-item"><ShoppingBag size={18} /><span><b>Customers</b> shop and track local orders.</span></div>
              <div className="auth-role-item"><Store size={18} /><span><b>Vendors</b> manage listings and orders.</span></div>
              <div className="auth-role-item"><Bike size={18} /><span><b>Riders</b> accept and complete deliveries.</span></div>
            </div>
          </div>
          <p className="auth-story-note"><LockKeyhole size={14} /> Each account type has a separate, role-protected workspace.</p>
        </section>

        <section className="auth-form-panel" aria-labelledby="register-title">
          <Link href="/" prefetch={false} className="auth-brand auth-mobile-brand">
            <span className="customer-brand-mark"><BrandMark /></span>
            <span><strong>RoadMan</strong><small>Local delivery</small></span>
          </Link>
          <span className="workspace-role-pill">Get started</span>
          <h1 id="register-title">Create your RoadMan account</h1>
          <p className="auth-form-intro">Choose how you will use RoadMan. One account keeps your details in one place.</p>
          <div className="role-picker" role="group" aria-label="Account type">
            {ROLE_OPTIONS.map((option) => {
              const Icon = option.icon;
              return (
                <button key={option.role} type="button" className={`role-option ${role === option.role ? "active" : ""}`} onClick={() => selectRole(option.role)} aria-pressed={role === option.role}>
                  <Icon size={21} />{option.label}
                </button>
              );
            })}
          </div>
          <div className="auth-role-callout"><Info size={15} />{ROLE_COPY[role]}</div>
          {error && <div className="error-banner" role="alert"><AlertCircle size={17} />{error}</div>}
          <form onSubmit={onSubmit} noValidate>
            <div className="auth-form-grid">
              <label className="auth-field" htmlFor="register-name">
                <span className="auth-field-label">Full name</span>
                <span className="auth-input-wrap">
                  <User size={17} className="auth-input-icon" aria-hidden="true" />
                  <input id="register-name" className="auth-input" autoComplete="name" required value={form.full_name} onChange={(event) => updateField("full_name", event.target.value)} placeholder="e.g. Ama Mensah" aria-invalid={Boolean(fieldErrors.full_name)} aria-describedby={fieldErrors.full_name ? "register-name-error" : undefined} />
                </span>
                {fieldErrors.full_name && <span id="register-name-error" className="auth-field-error"><AlertCircle size={12} />{fieldErrors.full_name}</span>}
              </label>
              {role === "vendor" && (
                <label className="auth-field" htmlFor="register-business">
                  <span className="auth-field-label">Business name</span>
                  <span className="auth-input-wrap">
                    <Store size={17} className="auth-input-icon" aria-hidden="true" />
                    <input id="register-business" className="auth-input" autoComplete="organization" required value={form.business_name} onChange={(event) => updateField("business_name", event.target.value)} placeholder="e.g. Accra Care Pharmacy" aria-invalid={Boolean(fieldErrors.business_name)} aria-describedby={fieldErrors.business_name ? "register-business-error" : undefined} />
                  </span>
                  {fieldErrors.business_name && <span id="register-business-error" className="auth-field-error"><AlertCircle size={12} />{fieldErrors.business_name}</span>}
                </label>
              )}
              <label className="auth-field auth-field-full" htmlFor="register-email">
                <span className="auth-field-label">Email address</span>
                <span className="auth-input-wrap">
                  <Mail size={17} className="auth-input-icon" aria-hidden="true" />
                  <input id="register-email" className="auth-input" type="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete="email" required value={form.email} onChange={(event) => updateField("email", event.target.value)} placeholder="name@example.com" aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? "register-email-error" : "register-email-hint"} />
                </span>
                {fieldErrors.email ? <span id="register-email-error" className="auth-field-error"><AlertCircle size={12} />{fieldErrors.email}</span> : <small id="register-email-hint" className="auth-field-hint">Use an email you check regularly. This is also your login.</small>}
              </label>
              {(role === "vendor" || role === "rider") && (
                <label className="auth-field auth-field-full" htmlFor="register-phone">
                  <span className="auth-field-label">Phone number <small>Ghana</small></span>
                  <span className="auth-input-wrap">
                    <Phone size={17} className="auth-input-icon" aria-hidden="true" />
                    <input id="register-phone" className="auth-input" type="tel" inputMode="tel" autoComplete="tel" required value={form.phone} onChange={(event) => updateField("phone", event.target.value)} placeholder="e.g. 024 123 4567" aria-invalid={Boolean(fieldErrors.phone)} aria-describedby={fieldErrors.phone ? "register-phone-error" : "register-phone-hint"} />
                  </span>
                  {fieldErrors.phone ? <span id="register-phone-error" className="auth-field-error"><AlertCircle size={12} />{fieldErrors.phone}</span> : <small id="register-phone-hint" className="auth-field-hint">Used for account and delivery coordination.</small>}
                </label>
              )}
              {role === "vendor" && (
                <label className="auth-field auth-field-full" htmlFor="register-category">
                  <span className="auth-field-label">Marketplace category</span>
                  <select id="register-category" className="auth-input" required value={vendorCategory} onChange={(event) => setVendorCategory(event.target.value as VendorCategory)} aria-describedby="register-category-hint">
                    {VENDOR_CATEGORIES.map((category) => <option key={category.value} value={category.value}>{category.label} — {category.description}</option>)}
                  </select>
                  <small id="register-category-hint" className="auth-field-hint">Choose the section where customers will discover your business.</small>
                </label>
              )}
              <label className="auth-field auth-field-full" htmlFor="register-password">
                <span className="auth-field-label">Create a password</span>
                <span className="auth-input-wrap has-action">
                  <LockKeyhole size={17} className="auth-input-icon" aria-hidden="true" />
                  <input id="register-password" className="auth-input" type={showPassword ? "text" : "password"} minLength={8} maxLength={128} autoComplete="new-password" required value={form.password} onChange={(event) => updateField("password", event.target.value)} placeholder="Choose a strong password" aria-invalid={Boolean(fieldErrors.password)} aria-describedby={fieldErrors.password ? "register-password-error" : "register-password-hint"} />
                  <button type="button" className="auth-input-action" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
                {fieldErrors.password ? <span id="register-password-error" className="auth-field-error"><AlertCircle size={12} />{fieldErrors.password}</span> : <small id="register-password-hint" className="auth-field-hint">At least 8 characters. Mix upper- and lowercase letters, numbers and symbols.</small>}
                {form.password && (
                  <span className="auth-password-strength" aria-live="polite">
                    <span className="auth-password-strength-track" data-level={strength.level} aria-hidden="true"><span /><span /><span /><span /></span>
                    <small>{strength.label}</small>
                  </span>
                )}
              </label>
            </div>
            <button type="submit" disabled={loading} className="roadman-btn-primary auth-submit">
              {loading ? <><Loader2 size={17} className="animate-spin" /> Creating account…</> : <>Create {role} account <ArrowRight size={17} /></>}
            </button>
          </form>
          <p className="auth-switch">Already have an account? <Link href="/login">Log in</Link></p>
          <p className="auth-trust-note"><Check size={12} /> No public admin registration. Staff access is provisioned internally.</p>
        </section>
      </div>
    </main>
  );
}
