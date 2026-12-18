"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";

const inputClass = "w-full rounded-[var(--radius)] border border-[var(--color-border-input)] bg-[var(--color-surface)] px-3 py-2 text-sm sm:text-[length:var(--text-base)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]";

export default function ChangePasswordPage() {
  const { logout } = useAuth();
  const { showToast } = useToast();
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
      showToast("Đổi mật khẩu thành công. Vui lòng đăng nhập lại.", "success");
      await logout("/login?passwordChanged=1");
    } catch (cause) {
      form.reset();
      setError(cause instanceof Error ? cause.message : "Không đổi được mật khẩu.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="w-full max-w-md mx-auto px-3 sm:px-4 lg:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-[length:var(--text-sm)] sm:text-[length:var(--text-base)] text-[var(--color-text-muted)] flex flex-wrap items-center gap-1.5">
        <Link href="/dashboard" className="hover:text-[var(--color-text)] transition">
          Tổng quan
        </Link>
        <span className="mx-1">/</span>
        <Link href="/settings" className="hover:text-[var(--color-text)] transition">
          Thiết lập
        </Link>
        <span className="mx-1">/</span>
        <span className="text-[var(--color-text)] font-medium">Đổi mật khẩu</span>
      </nav>

      {/* Page Header */}
      <header className="border-b border-[var(--color-border)] pb-3 sm:pb-4">
        <h1 className="text-xl sm:text-2xl font-semibold text-[var(--color-text)] leading-tight">
          Đổi mật khẩu tài khoản
        </h1>
        <p className="mt-1 text-[length:var(--text-sm)] sm:text-[length:var(--text-base)] text-[var(--color-text-muted)] max-w-md">
          Mật khẩu mới phải từ 12 đến 128 ký tự. Sau khi đổi, bạn sẽ được đăng xuất khỏi tất cả thiết bị.
        </p>
      </header>

      {/* Change Password Form */}
      <form className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-5 space-y-5" onSubmit={(event) => void submit(event)}>
        <fieldset className="space-y-5" disabled={saving}>
          <legend className="text-lg font-semibold text-[var(--color-text)] mb-2">Đổi mật khẩu</legend>
          <label className="block space-y-1.5 text-sm sm:text-[length:var(--text-base)] font-medium">
            <span>Mật khẩu hiện tại</span>
            <input className={inputClass} name="currentPassword" type="password" autoComplete="current-password" required maxLength={512} />
          </label>
          <label className="block space-y-1.5 text-sm sm:text-[length:var(--text-base)] font-medium">
            <span>Mật khẩu mới (12 đến 128 ký tự)</span>
            <input className={inputClass} name="newPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
          </label>
          <label className="block space-y-1.5 text-sm sm:text-[length:var(--text-base)] font-medium">
            <span>Nhập lại mật khẩu mới</span>
            <input className={inputClass} name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128} />
          </label>
          <p className="text-sm sm:text-[length:var(--text-base)] text-[var(--color-text-muted)]">Bạn sẽ cần đăng nhập lại trên các thiết bị đang dùng.</p>
          {error && <p className="text-sm sm:text-[length:var(--text-base)] text-red-700" role="alert">{error}</p>}
          <button type="submit" className="w-full rounded-[var(--radius)] bg-[var(--color-primary)] px-4 py-2.5 text-sm sm:text-[length:var(--text-base)] font-semibold text-[var(--color-primary-contrast)] hover:bg-[var(--color-primary-hover)] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
            {saving ? "Đang cập nhật…" : "Đổi mật khẩu"}
          </button>
        </fieldset>
      </form>

      <Link
        href="/settings"
        className="inline-flex items-center gap-1.5 text-sm sm:text-[length:var(--text-base)] text-[var(--color-text-muted)] hover:text-[var(--color-text)] transition"
      >
        ← Quay lại Thiết lập
      </Link>
    </div>
  );
}