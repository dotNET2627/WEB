"use client";

import { useEffect, useState } from "react";
import { formatDateTime } from "@/lib/format";
import { staffAdminService, type SecurityAuditAlert } from "@/services/staff-admin-service";
import { adminButton, adminPanel } from "./controls";

export function AuditAlerts() {
  const [alerts, setAlerts] = useState<SecurityAuditAlert[]>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void staffAdminService.auditAlerts(controller.signal).then((results) => {
      if (!controller.signal.aborted) setAlerts(results);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Không thể tải cảnh báo.");
    });
    return () => controller.abort();
  }, [refresh]);

  return (
    <section className={`${adminPanel} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Cảnh báo an ninh trong 15 phút qua</h2>
        <button type="button" className={adminButton} onClick={() => {
          setError("");
          setAlerts(undefined);
          setRefresh((value) => value + 1);
        }}>Cập nhật cảnh báo</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {!alerts && !error && <p role="status" className="text-sm text-slate-800">Đang kiểm tra hoạt động…</p>}
      {alerts?.length === 0 && <p className="text-sm text-slate-800">Chưa có hoạt động đạt ngưỡng cảnh báo.</p>}
      {Boolean(alerts?.length) && (
        <ul className="divide-y divide-slate-200">
          {alerts?.map((alert) => (
            <li key={`${alert.kind}/${alert.ipAddress ?? alert.actorId}/${alert.clinicId ?? ""}`} className="py-3 text-sm">
              <p className="font-medium text-amber-800">
                {alert.kind === "auth.login_failed"
                  ? `${alert.count} lượt đăng nhập thất bại từ cùng địa chỉ IP`
                  : `${alert.count} hồ sơ bệnh nhân được mở tại cùng chi nhánh`}
              </p>
              <p className="mt-1 break-all text-slate-800">
                {alert.ipAddress ?? `Nhân viên ${alert.actorId} · Chi nhánh ${alert.clinicId}`} · {formatDateTime(alert.lastSeenAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
