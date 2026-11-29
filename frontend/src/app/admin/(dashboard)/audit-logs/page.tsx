"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AdminPagination, AdminPasswordField, adminButton, adminField, adminPanel, readAdminConfirmation } from "@/features/staff-admin/controls";
import { AuditAlerts } from "@/features/staff-admin/AuditAlerts";
import { formatDateTime } from "@/lib/format";
import { staffAdminService, type AuditEntry } from "@/services/staff-admin-service";
import type { PagedResponse } from "@/types/api";

const labels: Record<string, string> = {
  "staff.create": "Tạo tài khoản",
  "staff.assignments": "Đổi phân công",
  "staff.activate": "Kích hoạt tài khoản",
  "staff.deactivate": "Vô hiệu hóa tài khoản",
  "staff.unlock": "Mở khóa đăng nhập",
  "staff.change_password": "Đổi mật khẩu",
  "invoice.refund": "Ghi nhận hoàn tiền",
  "bank_transfer.receive": "Nhận giao dịch ngân hàng",
  "bank_transfer.resolve": "Xác nhận đối soát VietQR",
  "portal.invite": "Cấp mã cổng bệnh nhân",
  "portal.revoke": "Thu hồi quyền cổng bệnh nhân",
  "portal.google_link": "Bệnh nhân liên kết tài khoản Google",
  "portal.otp_link": "Bệnh nhân liên kết số điện thoại",
  "auth.login_failed": "Đăng nhập thất bại",
  "patient.read_detail": "Xem hồ sơ bệnh nhân",
  "audit.export": "Xuất nhật ký kiểm toán",
  "role.create": "Tạo vai trò",
  "role.permissions": "Đổi quyền vai trò"
};

export default function AdminAuditLogsPage() {
  const [params, setParams] = useState(new URLSearchParams());
  const [result, setResult] = useState<PagedResponse<AuditEntry>>();
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exported, setExported] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    staffAdminService.listAudit(params, controller.signal).then((page) => {
      if (!controller.signal.aborted) setResult(page);
    }).catch((cause: Error) => {
      if (!controller.signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  }, [params]);

  function load(query: URLSearchParams) {
    setResult(undefined);
    setError("");
    setParams(query);
  }

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const query = new URLSearchParams();
    const actor = String(values.get("actorId") ?? "").trim();
    const operation = String(values.get("operation") ?? "");
    const from = String(values.get("from") ?? "");
    const to = String(values.get("to") ?? "");
    if (actor) query.set("actorId", actor);
    if (operation) query.set("operation", operation);
    if (from) query.set("from", new Date(from).toISOString());
    if (to) query.set("to", new Date(to).toISOString());
    load(query);
  }

  async function exportLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const { password } = readAdminConfirmation(form, new FormData(form));
    setExporting(true);
    setExportError("");
    setExported(false);
    try {
      const file = await staffAdminService.exportAudit(params, password);
      const url = URL.createObjectURL(file);
      const download = document.createElement("a");
      download.href = url;
      download.download = "audit-logs.csv";
      download.click();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setExported(true);
      load(new URLSearchParams(params));
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Không thể xuất nhật ký.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Nhật ký kiểm toán</h1>
      <AuditAlerts />
      <form className={`${adminPanel} grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_auto] xl:items-end`} onSubmit={filter}>
        <label className="space-y-1 text-sm font-medium"><span>Mã người thực hiện</span><input className={adminField} name="actorId" maxLength={36} pattern="[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}" /></label>
        <label className="space-y-1 text-sm font-medium">
          <span>Hành động</span>
          <select className={adminField} name="operation">
            <option value="">Tất cả hành động</option>
            {Object.entries(labels).map(([operation, label]) => <option key={operation} value={operation}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-sm font-medium"><span>Từ thời điểm</span><input className={`${adminField} [color-scheme:dark]`} type="datetime-local" name="from" /></label>
        <label className="space-y-1 text-sm font-medium"><span>Đến trước thời điểm</span><input className={`${adminField} [color-scheme:dark]`} type="datetime-local" name="to" /></label>
        <button type="submit" className={adminButton}>Lọc nhật ký</button>
      </form>
      <details className={adminPanel}>
        <summary className="cursor-pointer font-semibold">Xuất nhật ký CSV</summary>
        <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={exportLog}>
          <p className="w-full text-sm text-slate-300">Tệp gồm mã và thời gian của các sự kiện theo bộ lọc đang áp dụng. Tối đa 5.000 bản ghi.</p>
          <AdminPasswordField />
          <button type="submit" disabled={exporting || !result} className={adminButton}>{exporting ? "Đang xuất…" : "Tải tệp CSV"}</button>
          {exportError && <p className="w-full text-sm text-red-300" role="alert">{exportError}</p>}
          {exported && <p className="w-full text-sm text-emerald-200" role="status">Đã xuất nhật ký.</p>}
        </form>
      </details>
      {error && <p role="alert" className="text-red-300">{error} <button type="button" className="underline" onClick={() => load(new URLSearchParams(params))}>Thử lại</button></p>}
      {!result && !error && <p role="status">Đang tải nhật ký…</p>}
      {result && (
        <section className={`${adminPanel} space-y-3`}>
          {result.items.length === 0 && <p className="text-sm text-slate-300">Không có giao dịch quản trị phù hợp.</p>}
          <ul className="divide-y divide-slate-700">
            {result.items.map((entry) => (
              <li key={entry.id} className="space-y-2 py-4 first:pt-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-semibold">{labels[entry.operation] ?? entry.operation}</h2>
                  <time className="text-sm text-slate-300" dateTime={entry.occurredAt}>{formatDateTime(entry.occurredAt)}</time>
                </div>
                {entry.reason && <p className="whitespace-pre-wrap break-words text-sm">{entry.reason}</p>}
                <details className="text-sm text-slate-300">
                  <summary className="cursor-pointer text-indigo-300">Chi tiết thay đổi</summary>
                  <dl className="mt-2 space-y-1">
                    <dt>Người thực hiện</dt><dd className="break-all font-mono text-xs">{entry.actorId === "00000000-0000-0000-0000-000000000000" ? "Chưa xác định" : entry.actorId}{entry.ipAddress && ` · ${entry.ipAddress}`}</dd>
                    {entry.clinicId && <><dt>Chi nhánh</dt><dd className="break-all font-mono text-xs">{entry.clinicId}</dd></>}
                    <dt>Đối tượng</dt><dd className="break-all font-mono text-xs">{entry.entityId}</dd>
                    {entry.before && <><dt>Giá trị trước</dt><dd className="break-all font-mono text-xs">{entry.before}</dd></>}
                    {entry.after && <><dt>Giá trị sau</dt><dd className="break-all font-mono text-xs">{entry.after}</dd></>}
                  </dl>
                </details>
              </li>
            ))}
          </ul>
          <AdminPagination result={result} onPage={(page) => {
            const query = new URLSearchParams(params);
            query.set("page", String(page));
            load(query);
          }} />
        </section>
      )}
    </div>
  );
}
