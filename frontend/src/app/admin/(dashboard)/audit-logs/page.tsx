"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Download, FilterX } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import {
  auditOperationLabel as operationLabel,
  auditOperationLabels as labels,
  auditEntityLabel,
  auditActorDisplay
} from "@/lib/audit-labels";
import { formatAuditChanges } from "@/lib/audit-format";
import { describePermission } from "@/features/staff-admin/permission-catalog";
import { readAdminPreferences, useAdminPreferences } from "@/lib/admin-preferences";
import { staffAdminService } from "@/services/staff-admin-service";
import type { AuditLogEntry, AuditLogPage } from "@/types/audit";
import { AdminActionDialog, AdminPageHeader, AdminPanel } from "@/components/admin/admin-ui";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { StatusTag } from "@/components/ui/status-tag";
import { useToast } from "@/components/ui/toast";
import { AuditAlerts } from "@/features/staff-admin/AuditAlerts";
import { adminButton, adminField, adminPrimary } from "@/features/staff-admin/controls";

export default function AdminAuditLogsPage() {
  const { showToast } = useToast();
  const preferences = useAdminPreferences();
  const filterRef = useRef<HTMLFormElement>(null);
  const [params, setParams] = useState(() => new URLSearchParams({ pageSize: String(readAdminPreferences().pageSize) }));
  const [result, setResult] = useState<AuditLogPage>();
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [selected, setSelected] = useState<AuditLogEntry>();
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
    if (from && to && new Date(from) >= new Date(to)) {
      setFormError("Thời điểm bắt đầu phải trước thời điểm kết thúc.");
      return;
    }
    if (actor) query.set("actorId", actor);
    if (operation) query.set("operation", operation);
    if (from) query.set("from", new Date(from).toISOString());
    if (to) query.set("to", new Date(to).toISOString());
    query.set("pageSize", String(preferences.pageSize));
    setFormError("");
    load(query);
  }

  function clearFilters() {
    filterRef.current?.reset();
    setFormError("");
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

  const roleNames = new Map((result?.roles ?? []).map((role) => [role.id, role.name]));
  const clinicNames = new Map((result?.clinics ?? []).map((clinic) => [clinic.id, clinic.name]));
  const formatContext = {
    roleName: (id: string) => roleNames.get(id),
    clinicName: (id: string) => clinicNames.get(id),
    permissionLabel: (permission: string) => describePermission(permission).label
  };
  const changes = selected
    ? formatAuditChanges(selected.before, selected.after, selected.operation, formatContext)
    : [];
  const actor = selected ? auditActorDisplay(selected.actorId, selected.actorName, selected.actorEmail) : undefined;

  const columns: Column<AuditLogEntry>[] = [
    {
      key: "occurredAt",
      width: "9.5rem",
      header: "Thời gian",
      render: (entry) => <time dateTime={entry.occurredAt} className="whitespace-nowrap text-[length:var(--text-sm)] tabular-nums">{formatDateTime(entry.occurredAt)}</time>
    },
    {
      key: "operation",
      width: "13rem",
      header: "Hành động",
      render: (entry) => (
        <div className="min-w-0">
          <p className="whitespace-nowrap font-medium text-[var(--color-text)]">{operationLabel(entry.operation)}</p>
          <p className="text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{auditEntityLabel(entry.entity)}</p>
        </div>
      )
    },
    {
      key: "actor",
      width: "13rem",
      header: "Người thực hiện",
      render: (entry) => {
        const display = auditActorDisplay(entry.actorId, entry.actorName, entry.actorEmail);
        const detail = [display.detail, entry.actorRoles.join(", ")].filter(Boolean).join(" · ");
        return (
          <div className="min-w-0">
            <p className="truncate font-medium text-[var(--color-text)]">{display.name}</p>
            {detail && <p className="truncate text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{detail}</p>}
          </div>
        );
      }
    },
    {
      key: "clinic",
      width: "12rem",
      header: "Chi nhánh",
      render: (entry) => (
        <span className="break-words text-[length:var(--text-sm)] text-[var(--color-text)]">
          {entry.clinicId ? clinicNames.get(entry.clinicId) ?? "—" : "Toàn hệ thống"}
        </span>
      )
    },
    {
      key: "actions",
      header: "Chi tiết",
      width: "6rem",
      align: "right",
      render: (entry) => (
        <button type="button" className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]" onClick={(event) => { event.stopPropagation(); setSelected(entry); }}>
          Xem
        </button>
      )
    }
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Truy vết thay đổi"
        title="Nhật ký kiểm toán"
        description="Mọi thao tác quản trị nhạy cảm được ghi lại cùng người thực hiện, vai trò, chi nhánh và lý do."
        actions={
          <button type="button" className="ui-button" onClick={() => { setExportError(""); setExportOpen(true); }}>
            <Download size={16} aria-hidden="true" /> Xuất CSV
          </button>
        }
      />

      <AuditAlerts />

      <AdminPanel padding="compact">
        <form ref={filterRef} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_auto] xl:items-end" onSubmit={filter}>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Mã người thực hiện</span>
            <input className={adminField} name="actorId" autoComplete="off" spellCheck={false} maxLength={36} pattern="[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}" placeholder="UUID…" />
          </label>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Hành động</span>
            <select className={adminField} name="operation">
              <option value="">Tất cả hành động</option>
              {Object.entries(labels).map(([operation, label]) => <option key={operation} value={operation}>{label}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]"><span>Từ thời điểm</span><input className={adminField} type="datetime-local" name="from" autoComplete="off" /></label>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]"><span>Đến trước thời điểm</span><input className={adminField} type="datetime-local" name="to" autoComplete="off" /></label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={adminPrimary}>Lọc</button>
            <button type="button" className={adminButton} onClick={clearFilters}><FilterX size={14} aria-hidden="true" /> Xóa lọc</button>
          </div>
          {formError && <p role="alert" className="text-[length:var(--text-sm)] text-[var(--status-danger-fg)] sm:col-span-2 xl:col-span-5">{formError}</p>}
        </form>
      </AdminPanel>

      <DataTable<AuditLogEntry>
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
        minWidth="56rem"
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
          <div className="space-y-5 text-[length:var(--text-sm)]">
            <section aria-label="Mã nhận diện" className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)] p-4">
              <dl className="grid gap-3 sm:grid-cols-[9rem_1fr]">
                <dt className="text-[var(--color-text-muted)]">Mã bản ghi</dt>
                <dd className="break-all font-mono text-[length:var(--text-xs)] text-[var(--color-text)]">{selected.id}</dd>
                <dt className="text-[var(--color-text-muted)]">Mã tài khoản</dt>
                <dd className="break-all font-mono text-[length:var(--text-xs)] text-[var(--color-text)]">{selected.actorId}</dd>
                <dt className="text-[var(--color-text-muted)]">Mã đối tượng</dt>
                <dd className="break-all font-mono text-[length:var(--text-xs)] text-[var(--color-text)]">{selected.entityId ?? "—"}</dd>
                <dt className="text-[var(--color-text-muted)]">Mã chi nhánh</dt>
                <dd className="break-all font-mono text-[length:var(--text-xs)] text-[var(--color-text)]">{selected.clinicId ?? "—"}</dd>
              </dl>
            </section>

            <dl className="grid gap-4 sm:grid-cols-[9rem_1fr]">
              <dt className="text-[var(--color-text-muted)]">Tài khoản</dt>
              <dd className="break-words text-[var(--color-text)]">
                {actor?.name}
                {actor?.detail && <span className="block text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{actor.detail}</span>}
              </dd>
              <dt className="text-[var(--color-text-muted)]">Vai trò</dt>
              <dd className="flex flex-wrap gap-1.5">
                {selected.actorRoles.length > 0
                  ? selected.actorRoles.map((role) => <StatusTag key={role} variant="neutral">{role}</StatusTag>)
                  : <span className="text-[var(--color-text-muted)]">—</span>}
              </dd>
              <dt className="text-[var(--color-text-muted)]">Hành động</dt>
              <dd className="text-[var(--color-text)]">{operationLabel(selected.operation)}</dd>
              <dt className="text-[var(--color-text-muted)]">Thời gian</dt>
              <dd className="text-[var(--color-text)]">{formatDateTime(selected.occurredAt)}</dd>
              <dt className="text-[var(--color-text-muted)]">Chi nhánh</dt>
              <dd className="text-[var(--color-text)]">
                {selected.clinicId ? clinicNames.get(selected.clinicId) ?? "—" : "Toàn hệ thống"}
              </dd>
              <dt className="text-[var(--color-text-muted)]">Đối tượng</dt>
              <dd className="text-[var(--color-text)]">{auditEntityLabel(selected.entity)}</dd>
              <dt className="text-[var(--color-text-muted)]">Lý do</dt>
              <dd className="whitespace-pre-wrap break-words text-[var(--color-text)]">{selected.reason || "—"}</dd>
            </dl>

            {changes.length > 0 && (
              <section aria-label="Thay đổi" className="space-y-2">
                <h3 className="font-semibold text-[var(--color-text)]">Thay đổi</h3>
                <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--color-border)]">
                  <table className="w-full min-w-[36rem] text-left text-[length:var(--text-xs)]">
                    <thead className="bg-[var(--color-bg)] text-[var(--color-text-muted)]">
                      <tr>
                        <th scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">Thông tin</th>
                        <th scope="col" className="px-3 py-2 font-semibold">Trước</th>
                        <th scope="col" className="px-3 py-2 font-semibold">Sau</th>
                      </tr>
                    </thead>
                    <tbody>
                      {changes.map((change) => (
                        <tr key={change.label} className="border-t border-[var(--color-border)] align-top">
                          <th scope="row" className="w-[9rem] whitespace-nowrap px-3 py-2 font-medium text-[var(--color-text-muted)]">{change.label}</th>
                          <td className="whitespace-pre-wrap break-words px-3 py-2 text-[var(--color-text)]">{change.before}</td>
                          <td className="whitespace-pre-wrap break-words px-3 py-2 text-[var(--color-text)]">{change.after}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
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
