import { AlertCircle, Loader2, type LucideIcon } from "lucide-react";
import { statusLabel } from "@/lib/workspace";

export function WorkspaceLoading() {
  return (
    <div className="loading-state" role="status">
      <Loader2 size={23} className="animate-spin" />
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
