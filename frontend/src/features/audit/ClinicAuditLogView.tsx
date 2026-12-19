"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Eye, FilterX, ShieldAlert } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { clinicAuditService } from "@/services/clinic-audit-service";
import type { AuditLogEntry, AuditLogPage } from "@/types/audit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { StatusTag } from "@/components/ui/status-tag";
import { auditOperationLabel, auditOperationLabels, auditEntityLabel as entityLabel, auditActorDisplay } from "@/lib/audit-labels";
import { formatAuditChanges } from "@/lib/audit-format";
import { describePermission } from "@/features/staff-admin/permission-catalog";
import { formatDateTime } from "@/lib/format";

const pageSize = 20;

function actorDisplay(entry: AuditLogEntry) {
  return auditActorDisplay(entry.actorId, entry.actorName, entry.actorEmail);
}

function AuditTarget({ entry, detail = false }: { entry: AuditLogEntry; detail?: boolean }) {
  const type = entityLabel(entry.entity);
  const isPatient = entry.entity === "patient";
  const name = entry.entityName?.trim() || (isPatient ? entry.patientName?.trim() : null);
  const code = isPatient ? entry.patientCode?.trim() : null;
  const deleted = entry.operation.endsWith(".delete");
  const fallback = deleted ? type + " đã xóa" : type;
  const identifier = !detail && !name && entry.entityId ? entry.entityId.slice(0, 8) + "…" : null;
  const subtitle = [name && type, code || identifier].filter(Boolean).join(" · ");

  return (
    <div className="min-w-0 py-1 text-[length:var(--text-sm)] text-[var(--color-text)]">
      <p className="break-words font-medium">{name || fallback}</p>
      {subtitle && (
        <p className="text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{subtitle}</p>
      )}
    </div>
  );
}

export function ClinicAuditLogView() {
  const { hasPermission, user } = useAuth();

  if (!hasPermission("audit.read")) {
    return (
      <section className="mx-auto max-w-xl rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-8 text-center">
        <div className="mx-auto grid size-12 place-items-center rounded-[var(--radius)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]">
          <ShieldAlert size={24} aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-[20px] font-semibold text-[var(--color-text)]">Không có quyền truy cập</h1>
        <p className="mt-2 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
          Nhật ký chi nhánh chỉ dành cho tài khoản được cấp quyền “Xem nhật ký chi nhánh”.
        </p>
      </section>
    );
  }

  if (!user?.activeClinicId) {
    return <p className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
      Chọn chi nhánh ở thanh điều hướng để xem nhật ký hoạt động.
    </p>;
  }

  return <ClinicAuditScopedView key={user.activeClinicId} />;
}

function ClinicAuditScopedView() {
  const filterRef = useRef<HTMLFormElement>(null);
  const [params, setParams] = useState(() => new URLSearchParams({ pageSize: String(pageSize) }));
  const [result, setResult] = useState<AuditLogPage>();
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [selected, setSelected] = useState<AuditLogEntry>();

  useEffect(() => {
    const controller = new AbortController();
    clinicAuditService.list(params, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) {
          setResult(page);
          setError("");
        }
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) {
          setResult(undefined);
          setError(cause.message);
        }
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
    const operation = String(values.get("operation") ?? "");
    const from = String(values.get("from") ?? "");
    const to = String(values.get("to") ?? "");
    if (from && to && new Date(from) >= new Date(to)) {
      setFormError("Thời điểm bắt đầu phải trước thời điểm kết thúc.");
      return;
    }
    setFormError("");
    const query = new URLSearchParams({ pageSize: String(pageSize) });
    if (operation) query.set("operation", operation);
    if (from) query.set("from", new Date(from).toISOString());
    if (to) query.set("to", new Date(to).toISOString());
    load(query);
  }

  const filtered = Boolean(params.get("operation") || params.get("from") || params.get("to"));

  function clearFilters() {
    filterRef.current?.reset();
    setFormError("");
    load(new URLSearchParams({ pageSize: String(pageSize) }));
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

  const columns: Column<AuditLogEntry>[] = [
    {
      key: "occurredAt",
      header: "Thời gian",
      render: (entry) => (
        <time dateTime={entry.occurredAt} className="whitespace-nowrap text-[length:var(--text-sm)] tabular-nums">
          {formatDateTime(entry.occurredAt)}
        </time>
      )
    },
    {
      key: "operation",
      header: "Hành động",
      render: (entry) => (
        <span className="font-medium text-[var(--color-text)]">{auditOperationLabel(entry.operation)}</span>
      )
    },
    {
      key: "actor",
      header: "Người thực hiện",
      render: (entry) => {
        const actor = actorDisplay(entry);
        return (
          <div className="min-w-0">
            <p className="truncate font-medium text-[var(--color-text)]">{actor.name}</p>
            {actor.detail && <p className="truncate text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{actor.detail}</p>}
          </div>
        );
      }
    },
    {
      key: "roles",
      header: "Vai trò",
      render: (entry) => (
        <span className="text-[length:var(--text-sm)] text-[var(--color-text)]">
          {entry.actorRoles.length > 0 ? entry.actorRoles.join(", ") : "—"}
        </span>
      )
    },
    {
      key: "entity",
      header: "Đối tượng",
      width: "18%",
      render: (entry) => <AuditTarget entry={entry} />
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (entry) => (
        <button
          type="button"
          className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]"
          onClick={(event) => { event.stopPropagation(); setSelected(entry); }}
        >
          <Eye size={14} aria-hidden="true" /> Xem
        </button>
      )
    }
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[length:var(--text-sm)] font-medium text-[var(--color-text-muted)]">Truy vết hoạt động</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[24px] font-semibold leading-tight text-[var(--color-text)]">
            Nhật ký chi nhánh
            <StatusTag variant="info">Chỉ chi nhánh hiện tại</StatusTag>
          </h1>
          <p className="mt-1 max-w-3xl text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
            Thao tác của nhân sự thuộc chi nhánh và các sự kiện gắn với chi nhánh đang chọn.
          </p>
        </div>
        {result && (
          <p className="text-[length:var(--text-sm)] text-[var(--color-text-muted)] tabular-nums">
            {result.totalCount.toLocaleString("vi-VN")} bản ghi
          </p>
        )}
      </header>

      <section className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
        <form ref={filterRef} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.2fr_1fr_1fr_auto] xl:items-end" onSubmit={filter}>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]" htmlFor="audit-operation">
            <span>Hành động</span>
            <select id="audit-operation" className="ui-field" name="operation" defaultValue={params.get("operation") ?? ""}>
              <option value="">Tất cả hành động</option>
              {Object.entries(auditOperationLabels).map(([operation, label]) => (
                <option key={operation} value={operation}>{label}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]" htmlFor="audit-from">
            <span>Từ thời điểm</span>
            <input id="audit-from" className="ui-field" type="datetime-local" name="from" autoComplete="off" />
          </label>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]" htmlFor="audit-to">
            <span>Đến trước thời điểm</span>
            <input id="audit-to" className="ui-field" type="datetime-local" name="to" autoComplete="off" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="ui-button-primary">Lọc</button>
            <button type="button" className="ui-button" onClick={clearFilters}>
              <FilterX size={14} aria-hidden="true" /> Xóa lọc
            </button>
          </div>
          {formError && <p role="alert" className="text-[length:var(--text-sm)] text-[var(--status-danger-fg)] sm:col-span-2 xl:col-span-4">{formError}</p>}
        </form>
      </section>

      <DataTable<AuditLogEntry>
        columns={columns}
        data={result?.items ?? []}
        keyExtractor={(entry) => entry.id}
        isLoading={!result && !error}
        error={error}
        onRetry={() => load(new URLSearchParams(params))}
        onRowClick={(entry) => setSelected(entry)}
        page={result?.page ?? 1}
        pageSize={result?.pageSize ?? pageSize}
        totalCount={result?.totalCount ?? 0}
        onPageChange={(page) => {
          const query = new URLSearchParams(params);
          query.set("page", String(page));
          load(query);
        }}
        emptyTitle="Chưa có hoạt động được ghi nhận"
        emptyDescription="Thử mở rộng khoảng thời gian hoặc bỏ bộ lọc hành động."
        isFiltered={filtered}
        onClearFilter={clearFilters}
        minWidth="60rem"
      />

      <Drawer
        isOpen={!!selected}
        onClose={() => setSelected(undefined)}
        title="Chi tiết hoạt động"
        description={selected ? `${auditOperationLabel(selected.operation)} · ${formatDateTime(selected.occurredAt)}` : undefined}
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
              </dl>
            </section>

            <dl className="grid gap-4 sm:grid-cols-[9rem_1fr]">
              <dt className="text-[var(--color-text-muted)]">Tài khoản</dt>
              <dd className="break-words text-[var(--color-text)]">
                {actorDisplay(selected).name}
                {actorDisplay(selected).detail && (
                  <span className="block text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{actorDisplay(selected).detail}</span>
                )}
              </dd>
              <dt className="text-[var(--color-text-muted)]">Vai trò</dt>
              <dd className="flex flex-wrap gap-1.5">
                {selected.actorRoles.length > 0
                  ? selected.actorRoles.map((role) => <StatusTag key={role} variant="neutral">{role}</StatusTag>)
                  : <span className="text-[var(--color-text-muted)]">—</span>}
              </dd>
              <dt className="text-[var(--color-text-muted)]">Hành động</dt>
              <dd className="text-[var(--color-text)]">{auditOperationLabel(selected.operation)}</dd>
              <dt className="text-[var(--color-text-muted)]">Thời gian</dt>
              <dd className="text-[var(--color-text)]">{formatDateTime(selected.occurredAt)}</dd>
              <dt className="text-[var(--color-text-muted)]">Đối tượng</dt>
              <dd className="min-w-0"><AuditTarget entry={selected} detail /></dd>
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
    </div>
  );
}
