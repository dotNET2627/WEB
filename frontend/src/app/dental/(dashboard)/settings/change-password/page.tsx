"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";
import { StatusTag } from "@/components/ui/status-tag";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  ShieldCheck
} from "lucide-react";

const card = "w-full rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-5";

function PasswordField({
  id,
  label,
  value,
  onChange,
  visible,
  onToggle,
  autoComplete,
  maxLength,
  placeholder
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  visible: boolean;
  onToggle: () => void;
  autoComplete: string;
  maxLength: number;
  placeholder: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">{label}</label>
      <div className="relative">
        <LockKeyhole size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" aria-hidden="true" />
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          maxLength={maxLength}
          placeholder={placeholder}
          className="ui-field pl-9 pr-12"
        />
        <button
          type="button"
          onClick={onToggle}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-[var(--radius)] text-[var(--color-text-muted)] transition-colors hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)]"
          aria-label={visible ? `Ẩn ${label.toLowerCase()}` : `Hiện ${label.toLowerCase()}`}
        >
          {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}

function Rule({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className={`flex items-center gap-2 text-[length:var(--text-sm)] ${ok ? "text-[var(--status-success-fg)]" : "text-[var(--color-text-muted)]"}`}>
      {ok ? <CheckCircle2 size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
      <span>{children}</span>
    </li>
  );
}

export default function ChangePasswordPage() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState({ current: false, next: false, confirm: false });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const lengthOk = newPassword.length >= 12 && newPassword.length <= 128;
  const differentOk = newPassword.length > 0 && newPassword !== currentPassword;
  const matchOk = confirmation.length > 0 && confirmation === newPassword;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentPassword) {
      setError("Vui lòng nhập mật khẩu hiện tại.");
      return;
    }
    if (!lengthOk) {
      setError("Mật khẩu mới phải có từ 12 đến 128 ký tự.");
      return;
    }
    if (!differentOk) {
      setError("Mật khẩu mới phải khác mật khẩu hiện tại.");
      return;
    }
    if (!matchOk) {
      setError("Mật khẩu nhập lại chưa khớp.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await apiClient.post<void, { currentPassword: string; newPassword: string }>("/api/v1/auth/change-password", { currentPassword, newPassword });
      showToast("Đổi mật khẩu thành công. Vui lòng đăng nhập lại.", "success");
      await logout("/dental/login?passwordChanged=1");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không đổi được mật khẩu.");
      setSaving(false);
    }
  }

  const roles = user?.roles?.length ? user.roles : ["Nhân viên"];

  return (
    <div className="w-full space-y-5 sm:space-y-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
        <Link href="/dental/dashboard" className="transition hover:text-[var(--color-text)]">Tổng quan</Link>
        <span aria-hidden="true">/</span>
        <Link href="/dental/settings" className="transition hover:text-[var(--color-text)]">Thiết lập</Link>
        <span aria-hidden="true">/</span>
        <span className="font-medium text-[var(--color-text)]">Đổi mật khẩu</span>
      </nav>

      <header className="border-b border-[var(--color-border)] pb-4 sm:pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[length:var(--text-xs)] font-semibold uppercase tracking-wider text-[var(--color-primary)]">Bảo mật tài khoản</p>
          <StatusTag variant="info">Bắt buộc đăng nhập lại</StatusTag>
        </div>
        <h1 className="mt-1 text-[length:var(--text-h1)] font-semibold leading-tight text-[var(--color-text)]">Đổi mật khẩu tài khoản</h1>
        <p className="mt-2 max-w-2xl text-[length:var(--text-sm)] leading-relaxed text-[var(--color-text-muted)]">
          Cập nhật mật khẩu mới để bảo vệ tài khoản làm việc của bạn. Sau khi đổi thành công, hệ thống sẽ đăng xuất khỏi thiết bị hiện tại.
        </p>
      </header>

      <div className="grid w-full items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <form noValidate onSubmit={(event) => void submit(event)} className={`${card} space-y-5`}>
          <header className="flex items-start gap-3 border-b border-[var(--color-border)] pb-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-[var(--radius)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
              <KeyRound size={18} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[length:var(--text-base)] font-semibold text-[var(--color-text)]">Thông tin mật khẩu</h2>
              <p className="mt-1 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">Nhập mật khẩu hiện tại để xác thực trước khi đặt mật khẩu mới.</p>
            </div>
          </header>

          <fieldset className="grid gap-4 xl:grid-cols-2" disabled={saving}>
            <div className="xl:col-span-2">
              <PasswordField
                id="currentPassword"
                label="Mật khẩu hiện tại"
                value={currentPassword}
                onChange={setCurrentPassword}
                visible={visible.current}
                onToggle={() => setVisible((previous) => ({ ...previous, current: !previous.current }))}
                autoComplete="current-password"
                maxLength={512}
                placeholder="Nhập mật khẩu hiện tại"
              />
            </div>
            <PasswordField
              id="newPassword"
              label="Mật khẩu mới"
              value={newPassword}
              onChange={setNewPassword}
              visible={visible.next}
              onToggle={() => setVisible((previous) => ({ ...previous, next: !previous.next }))}
              autoComplete="new-password"
              maxLength={128}
              placeholder="Từ 12 đến 128 ký tự"
            />
            <PasswordField
              id="confirmation"
              label="Nhập lại mật khẩu mới"
              value={confirmation}
              onChange={setConfirmation}
              visible={visible.confirm}
              onToggle={() => setVisible((previous) => ({ ...previous, confirm: !previous.confirm }))}
              autoComplete="new-password"
              maxLength={128}
              placeholder="Nhập lại mật khẩu mới"
            />
          </fieldset>

          <ul className="grid gap-2 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-4 sm:grid-cols-3" aria-label="Yêu cầu mật khẩu">
            <Rule ok={lengthOk}>Từ 12 đến 128 ký tự</Rule>
            <Rule ok={differentOk}>Khác mật khẩu hiện tại</Rule>
            <Rule ok={matchOk}>Hai lần nhập khớp nhau</Rule>
          </ul>

          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-[var(--radius)] border border-[var(--color-danger)] bg-[var(--status-danger-bg)] p-3 text-[length:var(--text-sm)] font-medium text-[var(--status-danger-fg)]">
              <AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-[var(--color-border)] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <Link href="/dental/settings" className="ui-button w-full sm:w-auto">
              <ArrowLeft size={16} aria-hidden="true" /> Quay lại Thiết lập
            </Link>
            <button type="submit" disabled={saving} className="ui-button-primary w-full sm:w-auto sm:min-w-44">
              <KeyRound size={16} aria-hidden="true" />
              {saving ? "Đang cập nhật…" : "Đổi mật khẩu"}
            </button>
          </div>
        </form>

        <aside className="w-full space-y-4 lg:sticky lg:top-20">
          <section className={card} aria-labelledby="change-password-account-title">
            <h2 id="change-password-account-title" className="text-[length:var(--text-base)] font-semibold text-[var(--color-text)]">Tài khoản đang đổi mật khẩu</h2>
            <dl className="mt-4 space-y-3 text-[length:var(--text-sm)]">
              <div>
                <dt className="text-[var(--color-text-muted)]">Họ tên</dt>
                <dd className="mt-0.5 font-medium text-[var(--color-text)]">{user?.fullName || "—"}</dd>
              </div>
              <div>
                <dt className="text-[var(--color-text-muted)]">Email</dt>
                <dd className="mt-0.5 break-all font-medium text-[var(--color-text)]">{user?.email || "—"}</dd>
              </div>
              <div>
                <dt className="text-[var(--color-text-muted)]">Vai trò</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {roles.map((role) => <StatusTag key={role} variant="info">{role}</StatusTag>)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="w-full rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-4 sm:p-5" aria-labelledby="change-password-tips-title">
            <div className="flex items-start gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
                <ShieldCheck size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 id="change-password-tips-title" className="text-[length:var(--text-sm)] font-semibold text-[var(--color-text)]">Lưu ý bảo mật</h2>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[length:var(--text-xs)] leading-relaxed text-[var(--color-text-muted)]">
                  <li>Không chia sẻ mật khẩu hoặc dùng chung tài khoản với người khác.</li>
                  <li>Chọn mật khẩu riêng, dễ nhớ với bạn nhưng khó đoán với người khác.</li>
                  <li>Đăng nhập lại ngay trên thiết bị sau khi đổi mật khẩu thành công.</li>
                </ul>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
