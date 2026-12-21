"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, LayoutList, LogOut, MonitorCog, ShieldCheck } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { clinicService } from "@/services/clinic-service";
import { useToast } from "@/components/ui/toast";
import { AdminPageHeader, AdminPanel } from "@/components/admin/admin-ui";
import { SlotDurationSettingPanel } from "@/components/settings/slot-duration-panel";
import { StatusTag } from "@/components/ui/status-tag";
import {
  readAdminPreferences,
  writeAdminPreferences,
  type AdminDensity,
  type AdminPageSize
} from "@/lib/admin-preferences";

export default function AdminSettingsPage() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const [density, setDensity] = useState<AdminDensity>("default");
  const [pageSize, setPageSize] = useState<AdminPageSize>(20);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState("Toàn chuỗi");

  useEffect(() => {
    const preferences = readAdminPreferences();
    setDensity(preferences.density);
    setPageSize(preferences.pageSize);
    setReduceMotion(preferences.reduceMotion);
  }, []);

  useEffect(() => {
    if (!user?.activeClinicId) {
      setScope("Toàn chuỗi");
      return;
    }
    let active = true;
    clinicService.getClinicById(user.activeClinicId)
      .then((clinic) => { if (active) setScope(clinic.name); })
      .catch(() => { if (active) setScope("Chi nhánh đang chọn"); });
    return () => { active = false; };
  }, [user?.activeClinicId]);

  function save() {
    writeAdminPreferences({ density, pageSize, reduceMotion });
    showToast("Đã lưu thiết lập quản trị.", "success");
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Tùy chọn khu quản trị"
        title="Thiết lập quản trị"
        description="Chỉ những tùy chọn có tác dụng thật trên trình duyệt này. Cấu hình máy chủ không hiển thị ở đây vì chưa có API."
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <div className="space-y-4">
          <SlotDurationSettingPanel />

          <AdminPanel title="Hiển thị bảng" description="Áp dụng cho các bảng quản trị trên trình duyệt này.">
            <div className="grid gap-3 sm:grid-cols-2">
              <DensityOption
                checked={density === "default"}
                label="Tiêu chuẩn (48px)"
                description="Thoáng, dễ đọc, phù hợp màn hình tiêu chuẩn."
                onSelect={() => setDensity("default")}
              />
              <DensityOption
                checked={density === "compact"}
                label="Gọn (36px)"
                description="Nhiều dòng hơn trên một màn hình, phù hợp rà soát nhanh."
                onSelect={() => setDensity("compact")}
              />
            </div>

            <label className="mt-4 block max-w-xs space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
              <span>Số hàng mặc định mỗi trang</span>
              <select className="ui-field" name="admin-page-size" value={pageSize} onChange={(event) => setPageSize(Number(event.target.value) as AdminPageSize)}>
                <option value={20}>20 hàng</option>
                <option value={50}>50 hàng</option>
                <option value={100}>100 hàng</option>
              </select>
            </label>

            <div className="mt-4 overflow-hidden rounded-[var(--radius)] border border-[var(--color-border)]" aria-label="Xem trước mật độ bảng">
              <table className="w-full text-left text-[length:var(--text-table)]">
                <thead className="border-b border-[var(--color-border)] bg-[var(--color-bg)]">
                  <tr><th className="px-3 py-2 font-semibold">Dòng mẫu</th><th className="px-3 py-2 font-semibold">Trạng thái</th></tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {[1, 2, 3].map((row) => (
                    <tr key={row} className={density === "compact" ? "h-9" : "h-12"}>
                      <td className="px-3">Nội dung xem trước {row}</td>
                      <td className="px-3"><StatusTag variant={row === 1 ? "success" : "neutral"}>{row === 1 ? "Hoạt động" : "Tạm dừng"}</StatusTag></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AdminPanel>

          <AdminPanel title="Chuyển động" description="Giảm hiệu ứng để phù hợp với người nhạy cảm chuyển động hoặc máy yếu.">
            <label className="flex items-start gap-3 text-[length:var(--text-sm)] text-[var(--color-text)]">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-[var(--color-primary)]"
                checked={reduceMotion}
                onChange={(event) => setReduceMotion(event.target.checked)}
              />
              <span>
                <span className="block font-medium">Giảm chuyển động trong khu quản trị</span>
                <span className="mt-0.5 block text-[length:var(--text-xs)] text-[var(--color-text-muted)]">Tắt transition và animation ở shell, bảng, drawer.</span>
              </span>
            </label>
          </AdminPanel>
        </div>

        <div className="space-y-4">
          <AdminPanel title="Phiên hiện tại">
            <div className="space-y-3 text-[length:var(--text-sm)]">
              <div><p className="text-[var(--color-text-muted)]">Tài khoản</p><p className="font-medium text-[var(--color-text)]">{user?.fullName ?? "—"}</p></div>
              <div><p className="text-[var(--color-text-muted)]">Email</p><p className="break-all font-medium text-[var(--color-text)]">{user?.email ?? "—"}</p></div>
              <div><p className="text-[var(--color-text-muted)]">Vai trò</p><div className="flex flex-wrap gap-1.5">{user?.roles?.length ? user.roles.map((role) => <StatusTag key={role} variant="info">{role}</StatusTag>) : <span className="text-[var(--color-text-muted)]">—</span>}</div></div>
              <div><p className="text-[var(--color-text-muted)]">Phạm vi</p><p className="font-medium text-[var(--color-text)]">{scope}</p></div>
              <div><p className="text-[var(--color-text-muted)]">Trạng thái phiên</p><StatusTag variant="success">Đang hoạt động</StatusTag></div>
            </div>
            <div className="mt-4 space-y-2">
              <Link href="/dental/settings/change-password" className="ui-button w-full">
                <KeyRound size={16} aria-hidden="true" /> Đổi mật khẩu
              </Link>
              <button type="button" className="ui-button w-full" disabled={busy} onClick={async () => {
                setBusy(true);
                try { await logout("/admin/login"); } finally { setBusy(false); }
              }}>
                <LogOut size={16} aria-hidden="true" /> {busy ? "Đang thoát…" : "Đăng xuất"}
              </button>
            </div>
          </AdminPanel>

          <AdminPanel title="Về hệ thống">
            <div className="space-y-3 text-[length:var(--text-sm)]">
              <div className="flex items-center gap-2"><MonitorCog size={16} className="text-[var(--color-primary)]" aria-hidden="true" /><p className="text-[var(--color-text-muted)]">Nền tảng</p><p className="ml-auto font-medium text-[var(--color-text)]">Web</p></div>
              <div className="flex items-center gap-2"><LayoutList size={16} className="text-[var(--color-primary)]" aria-hidden="true" /><p className="text-[var(--color-text-muted)]">Khu vực</p><p className="ml-auto font-medium text-[var(--color-text)]">Quản trị toàn chuỗi</p></div>
              <div className="flex items-center gap-2"><ShieldCheck size={16} className="text-[var(--color-primary)]" aria-hidden="true" /><p className="text-[var(--color-text-muted)]">Quyền truy cập</p><p className="ml-auto font-medium text-[var(--color-text)]">SuperAdmin</p></div>
            </div>
          </AdminPanel>

          <div className="flex justify-end">
            <button type="button" className="ui-button-primary" onClick={save}>Lưu thiết lập</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function DensityOption({ checked, label, description, onSelect }: {
  checked: boolean;
  label: string;
  description: string;
  onSelect: () => void;
}) {
  return (
    <label className={
      checked
        ? "flex cursor-pointer items-start gap-3 rounded-[var(--radius)] border border-[var(--color-primary)] bg-[var(--color-primary-soft)] p-3.5"
        : "flex cursor-pointer items-start gap-3 rounded-[var(--radius)] border border-[var(--color-border)] p-3.5 hover:bg-[var(--color-surface-muted)]"
    }>
      <input type="radio" name="admin-density" className="mt-1 size-4 shrink-0 accent-[var(--color-primary)]" checked={checked} onChange={onSelect} />
      <span className="min-w-0">
        <span className="block text-[length:var(--text-sm)] font-semibold text-[var(--color-text)]">{label}</span>
        <span className="mt-0.5 block text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{description}</span>
      </span>
    </label>
  );
}
