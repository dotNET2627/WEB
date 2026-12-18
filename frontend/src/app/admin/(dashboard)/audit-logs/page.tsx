"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Download, Eye, FilterX } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { readAdminPreferences, useAdminPreferences } from "@/lib/admin-preferences";
import { staffAdminService, type AuditEntry } from "@/services/staff-admin-service";
import type { PagedResponse } from "@/types/api";
import { AdminActionDialog, AdminPageHeader, AdminPanel } from "@/components/admin/admin-ui";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { useToast } from "@/components/ui/toast";
import { AuditAlerts } from "@/features/staff-admin/AuditAlerts";
import { adminButton, adminField, adminPrimary } from "@/features/staff-admin/controls";

const labels: Record<string, string> = {
  "staff.profile": "Chỉnh sửa thông tin nhân viên",
  "staff.create": "Tạo tài khoản",
  "staff.assignments": "Đổi phân công",
  "staff.activate": "Kích hoạt tài khoản",
  "staff.deactivate": "Vô hiệu hóa tài khoản",
  "staff.unlock": "Mở khóa đăng nhập",
  "staff.change_password": "Đổi mật khẩu",
  "receipt.allocate": "Phân bổ tiền thu",
  "receipt.update": "Chỉnh sửa phiếu thu",
  "receipt.delete": "Xóa phiếu thu",
  "invoice.refund": "Ghi nhận hoàn tiền",
  "bank_transfer.receive": "Nhận giao dịch ngân hàng",
  "bank_transfer.resolve": "Xác nhận đối soát VietQR",
  "portal.invite": "Cấp mã cổng bệnh nhân",
  "portal.revoke": "Thu hồi quyền cổng bệnh nhân",
  "portal.google_link": "Bệnh nhân liên kết tài khoản Google",
  "portal.otp_link": "Bệnh nhân liên kết số điện thoại",
  "auth.login_failed": "Đăng nhập thất bại",
  "patient.create": "Tạo hồ sơ bệnh nhân",
  "patient.update": "Cập nhật hồ sơ bệnh nhân",
  "patient.read_detail": "Xem hồ sơ bệnh nhân",
  "patient.verify": "Xác minh hồ sơ bệnh nhân",
  "audit.export": "Xuất nhật ký kiểm toán",
  "role.create": "Tạo vai trò",
  "role.permissions": "Đổi quyền vai trò"
};

function operationLabel(operation: string) {
  return labels[operation] ?? `Chưa có nhãn (${operation})`;
}

function shortId(id: string | null) {
  if (!id) return "—";
  if (id === "00000000-0000-0000-0000-000000000000") return "Chưa xác định";
  return id.length > 13 ? `${id.slice(0, 8)}…` : id;
}

const entityLabels: Record<string, string> = {
  patient: "Bệnh nhân", staff: "Nhân viên", user: "Tài khoản", role: "Vai trò", clinic: "Chi nhánh",
  invoice: "Hóa đơn", receipt: "Phiếu thu", treatment_plan: "Kế hoạch điều trị",
  treatment_progress: "Quá trình điều trị", bank_transfer: "Chuyển khoản", auditLogs: "Nhật ký kiểm toán"
};

function targetLabel(entry: AuditEntry) {
  const kind = entityLabels[entry.entity] ?? entry.entity;
  const name = entry.entityName || (entry.entityId && shortId(entry.entityId));
  return name ? `${kind} · ${name}` : kind;
}

export default function AdminAuditLogsPage() {
  const { showToast } = useToast();
  const preferences = useAdminPreferences();
  const filterRef = useRef<HTMLFormElement>(null);
  const [params, setParams] = useState(() => new URLSearchParams({ pageSize: String(readAdminPreferences().pageSize) }));
  const [result, setResult] = useState<PagedResponse<AuditEntry>>();
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<AuditEntry>();
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    staffAdminService.listAudit(params, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) {
          setResult(page);
          setError("");
        }
      })
      .catch((cause: Error) => {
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
    query.set("pageSize", String(preferences.pageSize));
    load(query);
  }

  function clearFilters() {
    filterRef.current?.reset();
    load(new URLSearchParams({ pageSize: String(preferences.pageSize) }));
  }

  async function exportLog(password: string) {
    setExporting(true);
    setExportError("");
    try {
      const file = await staffAdminService.exportAudit(params, password);
      const url = URL.createObjectURL(file);
      const download = document.createElement("a");
      download.href = url;
      download.download = "audit-logs.csv";
      download.click();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
      setExportOpen(false);
      showToast("Đã xuất nhật ký kiểm toán.", "success");
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : "Không thể xuất nhật ký.");
    } finally {
      setExporting(false);
    }
  }

  const columns: Column<AuditEntry>[] = [
    {
      key: "occurredAt",
      header: "Thời gian",
      render: (entry) => <time dateTime={entry.occurredAt} className="whitespace-nowrap text-[var(--text-sm)] tabular-nums">{formatDateTime(entry.occurredAt)}</time>
    },
    {
      key: "operation",
      header: "Hành động",
      render: (entry) => <span className="font-medium text-[var(--color-text)]">{operationLabel(entry.operation)}</span>
    },
    {
      key: "actor",
      header: "Người thực hiện",
      render: (entry) => <span>{entry.actorName || shortId(entry.actorId)}</span>
    },
    {
      key: "entity",
      header: "Đối tượng",
      render: (entry) => (
        <span className="text-[var(--text-sm)] text-[var(--color-text)]">
          {targetLabel(entry)}
        </span>
      )
    },
    {
      key: "clinic",
      header: "Chi nhánh",
      render: (entry) => <span>{entry.clinicName || shortId(entry.clinicId)}</span>
    },
    {
      key: "actions",
      header: "Chi tiết",
      align: "right",
      render: (entry) => (
        <button type="button" className="inline-flex size-9 items-center justify-center rounded-lg border border-green-600 bg-green-50 text-green-800 hover:bg-green-100 focus-visible:outline-green-700" title="Xem chi tiết" aria-label={`Xem chi tiết · ${operationLabel(entry.operation)} · ${formatDateTime(entry.occurredAt)}`} onClick={(event) => { event.stopPropagation(); setSelected(entry); }}>
          <Eye size={18} aria-hidden="true" />
        </button>
      )
    }
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Truy vết thay đổi"
        title="Nhật ký kiểm toán"
        description="Mọi thao tác quản trị nhạy cảm được ghi lại cùng người thực hiện, chi nhánh và lý do."
        actions={
          <button type="button" className="ui-button" onClick={() => { setExportError(""); setExportOpen(true); }}>
            <Download size={16} aria-hidden="true" /> Xuất CSV
          </button>
        }
      />

      <AuditAlerts />

      <AdminPanel padding="compact">
        <form ref={filterRef} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_auto] xl:items-end" onSubmit={filter}>
          <label className="space-y-1 text-[var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Mã người thực hiện</span>
            <input className={adminField} name="actorId" autoComplete="off" spellCheck={false} maxLength={36} pattern="[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}" placeholder="UUID…" />
          </label>
          <label className="space-y-1 text-[var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Hành động</span>
            <select className={adminField} name="operation">
              <option value="">Tất cả hành động</option>
              {Object.entries(labels).map(([operation, label]) => <option key={operation} value={operation}>{label}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-[var(--text-sm)] font-medium text-[var(--color-text)]"><span>Từ thời điểm</span><input className={adminField} type="datetime-local" name="from" autoComplete="off" /></label>
          <label className="space-y-1 text-[var(--text-sm)] font-medium text-[var(--color-text)]"><span>Đến trước thời điểm</span><input className={adminField} type="datetime-local" name="to" autoComplete="off" /></label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={adminPrimary}>Lọc</button>
            <button type="button" className={adminButton} onClick={clearFilters}><FilterX size={14} aria-hidden="true" /> Xóa lọc</button>
          </div>
        </form>
      </AdminPanel>

      <DataTable<AuditEntry>
        columns={columns}
        data={result?.items ?? []}
        keyExtractor={(entry) => entry.id}
        isLoading={!result && !error}
        error={error}
        onRetry={() => load(new URLSearchParams(params))}
        onRowClick={(entry) => setSelected(entry)}
        page={result?.page ?? 1}
        pageSize={result?.pageSize ?? 20}
        totalCount={result?.totalCount ?? 0}
        onPageChange={(page) => {
          const query = new URLSearchParams(params);
          query.set("page", String(page));
          load(query);
        }}
        emptyTitle="Chưa có giao dịch quản trị"
        emptyDescription="Thử mở rộng khoảng thời gian hoặc xóa bộ lọc."
        isFiltered={Boolean(params.get("actorId") || params.get("operation") || params.get("from") || params.get("to"))}
        onClearFilter={clearFilters}
        density={preferences.density}
        minWidth="60rem"
      />

      <Drawer
        isOpen={!!selected}
        onClose={() => setSelected(undefined)}
        title="Chi tiết nhật ký"
        description={selected ? `${operationLabel(selected.operation)} · ${formatDateTime(selected.occurredAt)}` : undefined}
        placement="right"
        width="wide"
      >
        {selected && (
          <dl className="grid gap-4 text-[var(--text-sm)] sm:grid-cols-[10rem_1fr]">
            <dt className="text-[var(--color-text-muted)]">Người thực hiện</dt>
            <dd className="break-all font-mono text-[var(--text-xs)] text-[var(--color-text)]">{selected.actorName && <div>{selected.actorName}</div>}{selected.actorId === "00000000-0000-0000-0000-000000000000" ? "Chưa xác định" : selected.actorId}</dd>
            <dt className="text-[var(--color-text-muted)]">IP</dt>
            <dd className="break-all font-mono text-[var(--text-xs)] text-[var(--color-text)]">{selected.ipAddress ?? "—"}</dd>
            <dt className="text-[var(--color-text-muted)]">Chi nhánh</dt>
            <dd className="break-all font-mono text-[var(--text-xs)] text-[var(--color-text)]">{selected.clinicName && <div>{selected.clinicName}</div>}{selected.clinicId ?? "—"}</dd>
            <dt className="text-[var(--color-text-muted)]">Đối tượng</dt>
            <dd className="break-all font-mono text-[var(--text-xs)] text-[var(--color-text)]">{selected.entityName && <div>{selected.entityName}</div>}{entityLabels[selected.entity] ?? selected.entity}{selected.entityId ? ` · ${selected.entityId}` : ""}</dd>
            <dt className="text-[var(--color-text-muted)]">Lý do</dt>
            <dd className="whitespace-pre-wrap break-words text-[var(--color-text)]">{selected.reason || "—"}</dd>
            <dt className="text-[var(--color-text-muted)]">Giá trị trước</dt>
            <dd className="whitespace-pre-wrap break-words font-mono text-[var(--text-xs)] text-[var(--color-text)]">{selected.before || "—"}</dd>
            <dt className="text-[var(--color-text-muted)]">Giá trị sau</dt>
            <dd className="whitespace-pre-wrap break-words font-mono text-[var(--text-xs)] text-[var(--color-text)]">{selected.after || "—"}</dd>
            <dt className="text-[var(--color-text-muted)]">Mã bản ghi</dt>
            <dd className="break-all font-mono text-[var(--text-xs)] text-[var(--color-text)]">{selected.id}</dd>
          </dl>
        )}
      </Drawer>

      <AdminActionDialog
        isOpen={exportOpen}
        title="Xuất nhật ký CSV"
        description="Tệp gồm các sự kiện theo bộ lọc đang áp dụng, tối đa 5.000 bản ghi."
        confirmLabel="Tải tệp CSV"
        requireReason={false}
        busy={exporting}
        error={exportError}
        onClose={() => setExportOpen(false)}
        onConfirm={async ({ password }) => exportLog(password)}
      />
    </div>
  );
}
