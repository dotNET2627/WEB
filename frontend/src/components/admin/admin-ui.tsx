"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import clsx from "clsx";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";

type AlertTone = "info" | "success" | "warning" | "danger";

const alertStyles: Record<AlertTone, string> = {
  info: "bg-[var(--status-info-bg)] text-[var(--status-info-fg)]",
  success: "bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
  warning: "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
  danger: "bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
};

const alertIcons: Record<AlertTone, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: AlertCircle
};

export function AdminAlert({
  tone = "info",
  children,
  action,
  onDismiss
}: {
  tone?: AlertTone;
  children: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
}) {
  const Icon = alertIcons[tone];
  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={clsx("flex items-start gap-3 rounded-[var(--radius)] px-4 py-3 text-[length:var(--text-sm)]", alertStyles[tone])}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 leading-relaxed">{children}</div>
      {action}
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Đóng thông báo" className="p-0.5 opacity-70 hover:opacity-100">
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 border-b border-[var(--color-border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-[length:var(--text-xs)] font-semibold uppercase tracking-[0.12em] text-[var(--color-primary)]">{eyebrow}</p>}
        <h1 className="text-[length:var(--text-h1)] font-semibold leading-tight text-[var(--color-text)]">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-[length:var(--text-sm)] leading-relaxed text-[var(--color-text-muted)]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function AdminPanel({
  title,
  description,
  actions,
  children,
  className,
  padding = "default"
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  padding?: "default" | "compact" | "none";
}) {
  return (
    <section className={clsx(
      "rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)]",
      padding === "none" ? "p-0" : padding === "compact" ? "p-4" : "p-5",
      className
    )}>
      {(title || actions) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-[18px] font-semibold text-[var(--color-text)]">{title}</h2>}
            {description && <p className="mt-1 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export interface AdminActionInput {
  reason: string;
  password: string;
}

export function AdminActionDialog({
  isOpen,
  title,
  description,
  confirmLabel,
  destructive = false,
  busy = false,
  error,
  requireReason = true,
  requirePassword = true,
  passwordLabel = "Mật khẩu quản trị",
  onClose,
  onConfirm
}: {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  busy?: boolean;
  error?: string;
  requireReason?: boolean;
  requirePassword?: boolean;
  passwordLabel?: string;
  onClose: () => void;
  onConfirm: (input: AdminActionInput) => void | Promise<void>;
}) {
  const reasonId = useId();
  const passwordId = useId();
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [localError, setLocalError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setReason("");
    setPassword("");
    setLocalError("");
  }, [isOpen]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (requireReason && !reason.trim()) {
      setLocalError("Vui lòng nhập lý do thay đổi.");
      return;
    }
    if (requirePassword && !password.trim()) {
      setLocalError("Vui lòng nhập mật khẩu quản trị.");
      return;
    }
    setLocalError("");
    void onConfirm({ reason: reason.trim(), password });
  }

  return (
    <Drawer isOpen={isOpen} onClose={onClose} title={title} description={description} placement="center">
      <form onSubmit={submit} aria-busy={busy} className="space-y-4">
        <fieldset disabled={busy} className="space-y-4">
          {requireReason && (
            <div className="space-y-1.5">
              <label htmlFor={reasonId} className="text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
                Lý do thay đổi <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span>
              </label>
              <textarea
                id={reasonId}
                name="reason"
                autoComplete="off"
                className="ui-field min-h-20 resize-y"
                value={reason}
                onChange={(event) => { setReason(event.target.value); if (localError) setLocalError(""); }}
                maxLength={500}
                required
              />
            </div>
          )}
          {requirePassword && (
            <div className="space-y-1.5">
              <label htmlFor={passwordId} className="text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
                {passwordLabel} <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span>
              </label>
              <input
                id={passwordId}
                name="adminPassword"
                className="ui-field"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => { setPassword(event.target.value); if (localError) setLocalError(""); }}
                maxLength={512}
                required
              />
            </div>
          )}
          {(localError || error) && <AdminAlert tone="danger">{localError || error}</AdminAlert>}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button type="button" className="ui-button" onClick={onClose} disabled={busy}>Hủy bỏ</button>
            <button
              type="submit"
              disabled={busy}
              className={destructive
                ? "ui-button border-[var(--color-danger)] text-[var(--color-danger)] hover:bg-[var(--status-danger-bg)]"
                : "ui-button-primary"}
            >
              {busy ? "Đang xử lý…" : confirmLabel}
            </button>
          </div>
        </fieldset>
      </form>
    </Drawer>
  );
}
