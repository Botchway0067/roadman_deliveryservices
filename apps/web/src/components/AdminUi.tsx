import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, type LucideIcon } from "lucide-react";

export type AdminTabOption<T extends string> = {
  value: T;
  label: string;
  count?: number;
  hint?: string;
  icon?: LucideIcon;
};

export function AdminPageHeader({
  eyebrow = "Admin console",
  title,
  description,
  icon: Icon,
  actions,
  backHref,
  backLabel = "Overview",
}: {
  eyebrow?: string;
  title: string;
  description: string;
  icon?: LucideIcon;
  actions?: ReactNode;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <header className="admin-header">
      <div className="admin-header-main">
        {Icon ? (
          <span className="admin-header-mark" aria-hidden="true">
            <Icon size={22} />
          </span>
        ) : null}
        <div>
          <span className="admin-header-eyebrow">{eyebrow}</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
      </div>
      {actions || backHref ? (
        <div className="admin-header-actions">
          {backHref ? (
            <Link href={backHref} className="role-secondary-button">
              <ArrowLeft size={16} /> Back to {backLabel.toLowerCase()}
            </Link>
          ) : null}
          {actions}
        </div>
      ) : null}
    </header>
  );
}

export function AdminTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  disabled = false,
}: {
  options: AdminTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  disabled?: boolean;
}) {
  return (
    <div className="admin-tabs" role="group" aria-label={ariaLabel}>
      {options.map((option) => {
        const Icon = option.icon;
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className={`admin-tab${active ? " active" : ""}`}
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(option.value)}
          >
            {Icon ? <Icon size={15} /> : null}
            <span>{option.label}</span>
            {typeof option.count === "number" ? <span className="admin-tab-count">{option.count}</span> : null}
            {option.hint ? <small className="admin-tab-hint">{option.hint}</small> : null}
          </button>
        );
      })}
    </div>
  );
}
