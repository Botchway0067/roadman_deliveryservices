"use client";

import { ShieldCheck, X, type LucideIcon } from "lucide-react";

export type ConfirmNoteInput = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  maxLength?: number;
  required?: boolean;
};

export function ConfirmDialog({
  title,
  description,
  note,
  noteInput,
  confirmLabel,
  busy,
  icon: Icon = ShieldCheck,
  onCancel,
  onConfirm,
}: {
  title: string;
  description: string;
  note?: string | null;
  noteInput?: ConfirmNoteInput;
  confirmLabel: string;
  busy: boolean;
  icon?: LucideIcon;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const blocked = busy || Boolean(noteInput?.required && !noteInput.value.trim());

  return (
    <div className="delivery-dialog-backdrop" role="presentation">
      <section
        className="delivery-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-description"
      >
        <div className="delivery-dialog-icon"><Icon size={22} /></div>
        <h2 id="confirm-dialog-title">{title}</h2>
        <p id="confirm-dialog-description">{description}</p>
        {note ? <p className="delivery-dialog-note">Audit note: {note}</p> : null}
        {noteInput ? (
          <label className="auth-field" style={{ marginTop: 14 }}>
            <span className="auth-field-label">
              Review note<small>{noteInput.required ? "Required" : "Optional"}</small>
            </span>
            <input
              className="auth-input"
              value={noteInput.value}
              maxLength={noteInput.maxLength ?? 255}
              placeholder={noteInput.placeholder}
              onChange={(event) => noteInput.onChange(event.target.value)}
            />
          </label>
        ) : null}
        <div className="delivery-dialog-actions">
          <button type="button" className="role-secondary-button" disabled={busy} onClick={onCancel}>
            <X size={15} /> Cancel
          </button>
          <button type="button" className="role-primary-button" disabled={blocked} onClick={onConfirm}>
            {busy ? "Saving…" : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}
