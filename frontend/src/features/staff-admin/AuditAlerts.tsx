"use client";

import { useEffect, useState } from "react";
import { RefreshCw, ShieldAlert } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { staffAdminService, type SecurityAuditAlert } from "@/services/staff-admin-service";
import { AdminAlert, AdminPanel } from "@/components/admin/admin-ui";

export function AuditAlerts() {
  const [alerts, setAlerts] = useState<SecurityAuditAlert[]>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    staffAdminService.auditAlerts(controller.signal)
      .then((results) => {
        if (!controller.signal.aborted) {
          setAlerts(results);
          setError("");
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Không thể tải cảnh báo.");
      });
    return () => controller.abort();
  }, [refresh]);

  return (
    <AdminPanel
      title="Cảnh báo an ninh"
      description="Hoạt động bất thường trong 15 phút gần nhất."
      padding="compact"
      actions={
        <button type="button" className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]" onClick={() => {
          setError("");
          setAlerts(undefined);
          setRefresh((value) => value + 1);
        }}>
          <RefreshCw size={14} aria-hidden="true" /> Cập nhật
        </button>
      }
    >
      {error && <AdminAlert tone="danger">{error}</AdminAlert>}
      {!alerts && !error && <p role="status" className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">Đang kiểm tra hoạt động…</p>}
      {alerts?.length === 0 && <p className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">Chưa có hoạt động đạt ngưỡng cảnh báo.</p>}
      {Boolean(alerts?.length) && (
        <ul className="divide-y divide-[var(--color-border)]">
          {alerts?.map((alert) => (
            <li key={`${alert.kind}/${alert.ipAddress ?? alert.actorId}/${alert.clinicId ?? ""}`} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <ShieldAlert size={18} className="mt-0.5 shrink-0 text-[var(--status-warning-fg)]" aria-hidden="true" />
              <div className="min-w-0 space-y-1 text-[length:var(--text-sm)]">
                <p className="font-medium text-[var(--color-text)]">
                  {alert.kind === "auth.login_failed"
                    ? `${alert.count} lượt đăng nhập thất bại từ cùng địa chỉ IP`
                    : `${alert.count} hồ sơ bệnh nhân được mở tại cùng chi nhánh`}
                </p>
                <p className="break-all text-[var(--color-text-muted)]">
                  {alert.ipAddress ?? `Nhân viên ${alert.actorId} · Chi nhánh ${alert.clinicId}`} · {formatDateTime(alert.lastSeenAt)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </AdminPanel>
  );
}
