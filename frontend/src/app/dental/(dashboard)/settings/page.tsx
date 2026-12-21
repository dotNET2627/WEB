"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/toast";
import { StatusTag } from "@/components/ui/status-tag";
import { SlotDurationSettingPanel } from "@/components/settings/slot-duration-panel";
import { apiClient } from "@/lib/api-client";
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  KeyRound,
  Lock,
  Save,
  Shield,
  Sliders,
  UserRound,
  Volume2
} from "lucide-react";

const card = "w-full rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-5";
const iconTile = "grid size-10 shrink-0 place-items-center rounded-[var(--radius)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]";
const fieldLabel = "block space-y-1.5 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]";

function initials(name?: string) {
  if (!name) return "NV";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] ?? "") + (parts.at(-1)?.[0] ?? "");
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <label className="relative inline-flex shrink-0 cursor-pointer items-center">
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        aria-label={label}
      />
      <span className="relative h-6 w-11 rounded-full bg-[var(--color-border-input)] transition-colors peer-checked:bg-[var(--color-primary)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--color-focus)] after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:after:translate-x-5" />
    </label>
  );
}

export default function SettingsPage() {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const canUpdateClinic = hasPermission("clinics.update");

  const [tableDensity, setTableDensity] = useState<"default" | "compact">("default");
  const [lockTimeoutMinutes, setLockTimeoutMinutes] = useState<number>(5);
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [unlockError, setUnlockError] = useState("");
  const unlockRef = useRef<HTMLInputElement>(null);

  const [appointmentSound, setAppointmentSound] = useState(true);
  const [checkInSound, setCheckInSound] = useState(true);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedDensity = localStorage.getItem("admin_table_density") as "default" | "compact" | null;
      if (savedDensity) setTableDensity(savedDensity);

      const savedTimeout = localStorage.getItem("admin_lock_timeout");
      if (savedTimeout) setLockTimeoutMinutes(Number(savedTimeout));

      const savedApptSound = localStorage.getItem("admin_appt_sound");
      if (savedApptSound !== null) setAppointmentSound(savedApptSound === "true");

      const savedCheckInSound = localStorage.getItem("admin_checkin_sound");
      if (savedCheckInSound !== null) setCheckInSound(savedCheckInSound === "true");
    }
  }, []);

  const handleSavePreferences = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem("admin_table_density", tableDensity);
      localStorage.setItem("admin_lock_timeout", lockTimeoutMinutes.toString());
      localStorage.setItem("admin_appt_sound", appointmentSound.toString());
      localStorage.setItem("admin_checkin_sound", checkInSound.toString());
    }
    showToast("Đã lưu thiết lập tùy chọn thành công.", "success");
  };

  const handleManualLock = () => {
    setIsScreenLocked(true);
    setUnlockPassword("");
    setUnlockError("");
  };

  const handleUnlock = async (event: React.FormEvent) => {
    event.preventDefault();
    const password = unlockPassword;
    if (!password.trim()) {
      setUnlockError("Vui lòng nhập mật khẩu xác nhận.");
      return;
    }
    setUnlocking(true);
    setUnlockError("");
    try {
      await apiClient.post<void, undefined>("/api/v1/auth/verify-password", undefined, {
        headers: { "X-Admin-Password": password }
      });
      setIsScreenLocked(false);
      setUnlockPassword("");
      showToast("Đã mở khóa màn hình làm việc.", "info");
    } catch (cause) {
      setUnlockPassword("");
      setUnlockError(cause instanceof Error && cause.message ? cause.message : "Mật khẩu không chính xác.");
      unlockRef.current?.focus();
    } finally {
      setUnlocking(false);
    }
  };

  const roles = user?.roles?.length ? user.roles : ["Nhân viên"];

  return (
    <>
      <div className="w-full space-y-5 sm:space-y-6">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
          <Link href="/dental/dashboard" className="transition hover:text-[var(--color-text)]">Tổng quan</Link>
          <span aria-hidden="true">/</span>
          <span className="font-medium text-[var(--color-text)]">Thiết lập</span>
        </nav>

        <header className="flex flex-col gap-4 border-b border-[var(--color-border)] pb-4 sm:pb-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="text-[length:var(--text-xs)] font-semibold uppercase tracking-wider text-[var(--color-primary)]">Không gian làm việc</p>
            <h1 className="mt-1 text-[length:var(--text-h1)] font-semibold leading-tight text-[var(--color-text)]">Thiết lập hệ thống &amp; cá nhân</h1>
            <p className="mt-2 max-w-2xl text-[length:var(--text-sm)] leading-relaxed text-[var(--color-text-muted)]">
              Tùy chỉnh cách hiển thị bảng dữ liệu, thời gian tự động khóa và âm thanh thông báo cho trình duyệt làm việc này.
            </p>
          </div>
          <div className="flex w-full flex-wrap gap-2 lg:w-auto lg:justify-end">
            <Link href="/dental/settings/change-password" className="ui-button flex-1 sm:flex-none">
              <KeyRound size={16} aria-hidden="true" /> Đổi mật khẩu
            </Link>
            <button type="button" onClick={handleManualLock} className="ui-button flex-1 sm:flex-none">
              <Lock size={16} aria-hidden="true" /> Khóa màn hình
            </button>
          </div>
        </header>

        <div className="grid w-full items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-5">
            {canUpdateClinic && (
              <SlotDurationSettingPanel fixedClinicId={user?.activeClinicId ?? undefined} />
            )}

            <section className={card} aria-labelledby="settings-density-title">
              <header className="flex items-start gap-3 border-b border-[var(--color-border)] pb-4">
                <span className={iconTile}><Sliders size={18} aria-hidden="true" /></span>
                <div className="min-w-0">
                  <h2 id="settings-density-title" className="text-[length:var(--text-base)] font-semibold text-[var(--color-text)]">Mật độ hiển thị bảng dữ liệu</h2>
                  <p className="mt-1 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">Chiều cao hàng áp dụng cho danh sách bệnh nhân, bác sĩ, lịch hẹn và hóa đơn.</p>
                </div>
              </header>

              <div className="mt-4 grid w-full gap-3 sm:grid-cols-2" role="radiogroup" aria-labelledby="settings-density-title">
                {([
                  { value: "default", title: "Tiêu chuẩn", height: "48px", description: "Khoảng cách thoáng, dễ đọc, phù hợp màn hình tiêu chuẩn và tablet.", rows: "py-2.5" },
                  { value: "compact", title: "Gọn", height: "36px", description: "Nhiều dòng dữ liệu hơn trên một màn hình, phù hợp rà soát nhanh.", rows: "py-1.5" }
                ] as const).map((option) => {
                  const active = tableDensity === option.value;
                  return (
                    <label
                      key={option.value}
                      className={`group flex cursor-pointer flex-col gap-3 rounded-[var(--radius)] border p-4 transition-colors ${
                        active
                          ? "border-[var(--color-primary)] bg-[var(--color-primary-soft)]"
                          : "border-[var(--color-border)] bg-[var(--color-surface)] hover:border-[var(--color-border-input)] hover:bg-[var(--color-surface-muted)]"
                      }`}
                    >
                      <span className="flex items-start gap-3">
                        <input
                          type="radio"
                          name="tableDensity"
                          value={option.value}
                          checked={active}
                          onChange={() => setTableDensity(option.value)}
                          className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--color-primary)]"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-[length:var(--text-sm)] font-semibold text-[var(--color-text)]">{option.title}</span>
                            <span className="rounded-[var(--radius)] bg-[var(--color-surface)] px-1.5 py-0.5 font-mono text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{option.height}</span>
                          </span>
                          <span className="mt-1 block text-[length:var(--text-xs)] leading-relaxed text-[var(--color-text-muted)]">{option.description}</span>
                        </span>
                      </span>
                      <span aria-hidden="true" className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2">
                        {[1, 2, 3].map((row) => (
                          <span key={row} className={`flex items-center gap-2 border-b border-[var(--color-border)] last:border-b-0 ${option.rows}`}>
                            <span className="size-1.5 rounded-full bg-[var(--color-border-input)]" />
                            <span className="h-1.5 flex-1 rounded-full bg-[var(--color-border)]" />
                            <span className="h-1.5 w-8 rounded-full bg-[var(--color-border)]" />
                          </span>
                        ))}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>

            <section className={card} aria-labelledby="settings-security-title">
              <header className="flex items-start gap-3 border-b border-[var(--color-border)] pb-4">
                <span className={iconTile}><Shield size={18} aria-hidden="true" /></span>
                <div className="min-w-0">
                  <h2 id="settings-security-title" className="text-[length:var(--text-base)] font-semibold text-[var(--color-text)]">Bảo mật &amp; tự động khóa</h2>
                  <p className="mt-1 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">Bảo vệ thông tin sức khỏe bệnh nhân khi rời khỏi quầy làm việc.</p>
                </div>
              </header>

              <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-end">
                <label className={fieldLabel} htmlFor="lock-timeout">
                  <span>Thời gian tự động khóa sau khi không thao tác</span>
                  <select
                    id="lock-timeout"
                    value={lockTimeoutMinutes}
                    onChange={(event) => setLockTimeoutMinutes(Number(event.target.value))}
                    className="ui-field cursor-pointer"
                  >
                    <option value={3}>3 phút không thao tác</option>
                    <option value={5}>5 phút không thao tác (Khuyến nghị)</option>
                    <option value={10}>10 phút không thao tác</option>
                    <option value={15}>15 phút không thao tác</option>
                  </select>
                </label>
                <p className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3 text-[length:var(--text-xs)] leading-relaxed text-[var(--color-text-muted)]">
                  Màn hình sẽ chuyển sang trạng thái khóa và yêu cầu nhập lại mật khẩu tài khoản để tiếp tục xem hồ sơ bệnh nhân.
                </p>
              </div>
            </section>

            <section className={card} aria-labelledby="settings-sound-title">
              <header className="flex items-start gap-3 border-b border-[var(--color-border)] pb-4">
                <span className={iconTile}><Bell size={18} aria-hidden="true" /></span>
                <div className="min-w-0">
                  <h2 id="settings-sound-title" className="text-[length:var(--text-base)] font-semibold text-[var(--color-text)]">Thông báo âm thanh vận hành</h2>
                  <p className="mt-1 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">Chọn các sự kiện cần phát âm thanh tại quầy tiếp nhận.</p>
                </div>
              </header>

              <div className="mt-4 divide-y divide-[var(--color-border)] rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface-muted)]">
                <div className="flex items-center justify-between gap-4 p-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <Volume2 size={18} className="mt-0.5 shrink-0 text-[var(--color-text-muted)]" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">Lịch hẹn mới đặt trực tuyến</p>
                      <p className="mt-1 text-[length:var(--text-xs)] leading-relaxed text-[var(--color-text-muted)]">Phát âm thanh khi bệnh nhân đặt lịch khám thành công trên Portal.</p>
                    </div>
                  </div>
                  <Toggle checked={appointmentSound} onChange={setAppointmentSound} label="Âm thanh lịch hẹn mới đặt trực tuyến" />
                </div>
                <div className="flex items-center justify-between gap-4 p-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <Volume2 size={18} className="mt-0.5 shrink-0 text-[var(--color-text-muted)]" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">Bệnh nhân check-in tại quầy</p>
                      <p className="mt-1 text-[length:var(--text-xs)] leading-relaxed text-[var(--color-text-muted)]">Báo chuông khi lễ tân quét mã tiếp nhận bệnh nhân vào phòng chờ.</p>
                    </div>
                  </div>
                  <Toggle checked={checkInSound} onChange={setCheckInSound} label="Âm thanh bệnh nhân check-in tại quầy" />
                </div>
              </div>
            </section>

            <div className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex items-start gap-2 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
                <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                <p>Thiết lập được lưu riêng trên trình duyệt này và áp dụng ngay cho các trang làm việc.</p>
              </div>
              <button
                type="button"
                onClick={handleSavePreferences}
                className="ui-button-primary w-full shrink-0 sm:w-auto"
              >
                <Save size={16} aria-hidden="true" /> Lưu tất cả thiết lập
              </button>
            </div>
          </div>

          <aside className="w-full space-y-4 xl:sticky xl:top-20">
            <section className={card} aria-labelledby="settings-account-title">
              <h2 id="settings-account-title" className="text-[length:var(--text-base)] font-semibold text-[var(--color-text)]">Phiên làm việc hiện tại</h2>
              <div className="mt-4 flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--color-primary-soft)] text-[length:var(--text-sm)] font-semibold uppercase text-[var(--color-primary)]">
                  {initials(user?.fullName)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[length:var(--text-sm)] font-semibold text-[var(--color-text)]">{user?.fullName || "Nhân viên phòng khám"}</p>
                  <p className="truncate text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{user?.email || "—"}</p>
                </div>
              </div>

              <dl className="mt-4 space-y-3 border-t border-[var(--color-border)] pt-4 text-[length:var(--text-sm)]">
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-[var(--color-text-muted)]">Vai trò</dt>
                  <dd className="flex flex-wrap justify-end gap-1.5">
                    {roles.map((role) => <StatusTag key={role} variant="info">{role}</StatusTag>)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--color-text-muted)]">Trạng thái</dt>
                  <dd><StatusTag variant="success">Đang hoạt động</StatusTag></dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--color-text-muted)]">Phạm vi</dt>
                  <dd className="text-right font-medium text-[var(--color-text)]">Chi nhánh đang chọn</dd>
                </div>
              </dl>

              <Link href="/dental/settings/change-password" className="ui-button mt-4 w-full">
                <KeyRound size={16} aria-hidden="true" /> Đổi mật khẩu
                <ArrowRight size={15} className="ml-auto" aria-hidden="true" />
              </Link>
            </section>

            <section className="w-full rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <UserRound size={18} className="mt-0.5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                <div>
                  <h2 className="text-[length:var(--text-sm)] font-semibold text-[var(--color-text)]">Cần thêm quyền?</h2>
                  <p className="mt-1 text-[length:var(--text-xs)] leading-relaxed text-[var(--color-text-muted)]">
                    Một số màn hình chỉ hiển thị theo vai trò được phân công. Liên hệ quản trị viên phòng khám nếu cần bổ sung quyền.
                  </p>
                </div>
              </div>
            </section>
          </aside>
        </div>
      </div>

      {isScreenLocked && (
        <div role="dialog" aria-modal="true" aria-labelledby="screen-lock-title" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm space-y-4 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 text-center shadow-[var(--shadow-overlay)] sm:p-6">
            <div className="mx-auto inline-flex rounded-[var(--radius)] bg-[var(--status-warning-bg)] p-3 text-[var(--status-warning-fg)]">
              <Lock size={22} aria-hidden="true" />
            </div>

            <div>
              <h2 id="screen-lock-title" className="text-[length:var(--text-lg)] font-semibold text-[var(--color-text)]">Màn hình đang khóa</h2>
              <p className="mt-1 text-[length:var(--text-sm)] leading-relaxed text-[var(--color-text-muted)]">
                Nhập mật khẩu tài khoản {user?.fullName || "của bạn"} để tiếp tục làm việc.
              </p>
            </div>

            <form onSubmit={handleUnlock} className="space-y-3 text-left">
              <label htmlFor="unlock-password" className="sr-only">Mật khẩu tài khoản</label>
              <input
                id="unlock-password"
                ref={unlockRef}
                name="password"
                type="password"
                autoComplete="current-password"
                autoFocus
                placeholder="Nhập mật khẩu xác nhận…"
                value={unlockPassword}
                onChange={(event) => setUnlockPassword(event.target.value)}
                className="ui-field focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]"
              />

              {unlockError && (
                <p role="alert" className="text-[length:var(--text-sm)] font-medium text-[var(--status-danger-fg)]">{unlockError}</p>
              )}

              <button
                type="submit"
                disabled={unlocking}
                className="ui-button-primary w-full disabled:cursor-not-allowed disabled:opacity-60"
              >
                {unlocking ? "Đang mở khóa…" : "Mở khóa làm việc"}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
