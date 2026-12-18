"use client";

import { useState, type FormEvent } from "react";
import { useAuth } from "@/hooks/useAuth";
import { apiClient } from "@/lib/api-client";

const inputClass = "w-full rounded-[var(--radius)] border border-[var(--color-border-input)] bg-[var(--color-surface)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-teal-600";

export function ChangePasswordForm() {
  const { logout } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const currentPassword = String(values.get("currentPassword") ?? "");
    const newPassword = String(values.get("newPassword") ?? "");
    if (newPassword !== values.get("confirmation")) {
      setError("Mật khẩu nhập lại chưa khớp.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await apiClient.post<void, { currentPassword: string; newPassword: string }>("/api/v1/auth/change-password", { currentPassword, newPassword });
      form.reset();
      await logout("/dental/login?passwordChanged=1");
    } catch (cause) {
      form.reset();
      setError(cause instanceof Error ? cause.message : "Không đổi được mật khẩu.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5" onSubmit={(event) => void submit(event)}>
      <fieldset className="space-y-3" disabled={saving}>
        <legend className="mb-3 text-lg font-semibold">Đổi mật khẩu</legend>
        <label className="block space-y-1 text-sm font-medium">
          <span>Mật khẩu hiện tại</span>
          <input className={inputClass} name="currentPassword" type="password" autoComplete="current-password" required maxLength={512} />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          <span>Mật khẩu mới (12 đến 128 ký tự)</span>
          <input className={inputClass} name="newPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          <span>Nhập lại mật khẩu mới</span>
          <input className={inputClass} name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
        </label>
        <p className="text-sm text-[var(--color-text-muted)]">Bạn sẽ cần đăng nhập lại trên các thiết bị đang dùng.</p>
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        <button type="submit" className="rounded-[var(--radius)] bg-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-[var(--color-primary-contrast)] disabled:opacity-50">
          {saving ? "Đang cập nhật…" : "Đổi mật khẩu"}
        </button>
      </fieldset>
    </form>
  );
}
