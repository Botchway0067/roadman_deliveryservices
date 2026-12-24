import type { ReactNode } from "react";
import { AlertCircle, type LucideIcon } from "lucide-react";
import { statusLabel } from "@/lib/workspace";

export type WorkspaceHeroSignal = {
  label: string;
  value: string | number;
  detail?: string;
};

export function WorkspaceHero({
  eyebrow,
  title,
  description,
  icon: Icon,
  actions,
  signals = [],
}: {
  eyebrow: string;
  title: string;
  description: string;
  icon: LucideIcon;
  actions?: ReactNode;
  signals?: WorkspaceHeroSignal[];
}) {
  return (
    <section className="workspace-hero" aria-label={title}>
      <span className="workspace-hero-orbit" aria-hidden="true" />
      <div className="workspace-hero-copy">
        <div className="workspace-hero-eyebrow">
          <span className="workspace-hero-icon" aria-hidden="true"><Icon size={16} /></span>
          {eyebrow}
        </div>
        <h1>{title}</h1>
        <p>{description}</p>
        {actions ? <div className="workspace-hero-actions">{actions}</div> : null}
      </div>
      {signals.length > 0 ? (
        <dl className="workspace-hero-signals">
          {signals.map((signal) => (
            <div key={signal.label}>
              <dt>{signal.label}</dt>
              <dd>{signal.value}</dd>
              {signal.detail ? <small>{signal.detail}</small> : null}
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}

export function WorkspaceLoading() {
  return (
    <div className="loading-state" role="status" aria-live="polite">
      <div className="workspace-skeleton" aria-hidden="true">
        <div className="workspace-skeleton-row">
          <div className="skeleton" />
          <div className="workspace-skeleton-lines">
            <div className="skeleton" style={{ width: "38%", height: 12 }} />
            <div className="skeleton" style={{ width: "74%", height: 18 }} />
          </div>
        </div>
        <div className="workspace-skeleton-row">
          <div className="skeleton" />
          <div className="workspace-skeleton-lines">
            <div className="skeleton" style={{ width: "30%", height: 12 }} />
            <div className="skeleton" style={{ width: "62%", height: 18 }} />
          </div>
        </div>
        <div className="workspace-skeleton-card">
          <div className="skeleton" style={{ width: "46%", height: 14 }} />
          <div className="skeleton" style={{ width: "100%", height: 12, marginTop: 12 }} />
          <div className="skeleton" style={{ width: "82%", height: 12, marginTop: 8 }} />
        </div>
      </div>
      <span className="sr-only">Loading workspace</span>
    </div>
  );
}

export function WorkspaceError({ message }: { message: string }) {
  return <div className="error-banner" role="alert"><AlertCircle size={16} />{message}</div>;
}

export function WorkspaceEmpty({
  title,
  description,
  icon: Icon,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon"><Icon size={24} /></span>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

export function WorkspaceStat({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  detail?: string;
  icon: LucideIcon;
}) {
  return (
    <article className="stat-card">
      <span className="stat-card-icon"><Icon size={18} /></span>
      <p>{label}</p>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </article>
  );
}

export function WorkspaceStatus({ status }: { status: string }) {
  return <span className="status-badge" data-status={status}>{statusLabel(status)}</span>;
}
