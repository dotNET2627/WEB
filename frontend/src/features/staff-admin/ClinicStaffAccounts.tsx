"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { formatDateTime } from "@/lib/format";
import { useAuth } from "@/hooks/useAuth";
import { clinicService } from "@/services/clinic-service";
import { clinicStaffService, type ClinicStaffAccount, type ClinicStaffRole } from "@/services/clinic-staff-service";
import type { PagedResponse } from "@/types/api";
import { AdminActionDialog } from "@/components/admin/admin-ui";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { StatusTag } from "@/components/ui/status-tag";
import { useToast } from "@/components/ui/toast";
import { adminButton, adminField, adminPrimary } from "./controls";

type Dialog =
  | { action: "view"; account: ClinicStaffAccount }
  | { action: "edit"; account: ClinicStaffAccount }
  | { action: "remove"; account: ClinicStaffAccount };

export function ClinicStaffAccounts() {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const clinicId = user?.activeClinicId ?? "";
  const filterRef = useRef<HTMLFormElement>(null);
  const [clinicName, setClinicName] = useState("");
  const [roles, setRoles] = useState<ClinicStaffRole[]>([]);
  const [result, setResult] = useState<PagedResponse<ClinicStaffAccount>>();
  const [params, setParams] = useState(() => new URLSearchParams({ page: "1", pageSize: "20" }));
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<Dialog>();
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    if (!clinicId || !hasPermission("settings.manage")) {
      setClinicName("");
      return;
    }
    const controller = new AbortController();
    clinicService.getClinicById(clinicId)
      .then((clinic) => { if (!controller.signal.aborted) setClinicName(clinic.name); })
      .catch(() => { /* header dùng mô tả chung khi không đọc được chi nhánh */ });
    return () => controller.abort();
  }, [clinicId, hasPermission]);

  useEffect(() => {
    if (!hasPermission("settings.manage")) return;
    const controller = new AbortController();
    clinicStaffService.roles(controller.signal)
      .then((data) => { if (!controller.signal.aborted) setRoles(data); })
      .catch((cause: Error) => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [hasPermission]);

  useEffect(() => {
    if (!clinicId || !hasPermission("settings.manage")) return;
    const controller = new AbortController();
    setResult(undefined);
    setError("");
    clinicStaffService.list(params, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult(data); })
      .catch((cause: Error) => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [clinicId, params, revision, hasPermission]);

  const reload = useCallback((query?: URLSearchParams) => {
    setResult(undefined);
    setError("");
    if (query) setParams(query);
    else setRevision((value) => value + 1);
  }, []);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const query = new URLSearchParams({ page: "1", pageSize: "20" });
    for (const [key, value] of form) {
      if (typeof value === "string" && value.trim()) query.set(key, value.trim());
    }
    reload(query);
  }

  function clearFilters() {
    filterRef.current?.reset();
    reload(new URLSearchParams({ page: "1", pageSize: "20" }));
  }

  function roleNames(account: ClinicStaffAccount) {
    const names = account.roleIds.map((id) => roles.find((role) => role.id === id)?.name ?? "Vai trò khác");
    return names.length ? names : ["Chưa gán vai trò"];
  }

  const columns: Column<ClinicStaffAccount>[] = [
    {
      key: "staff",
      header: "Nhân sự",
      render: (account) => (
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-[var(--color-text)]">{account.fullName}</p>
            {account.id === user?.id && <StatusTag variant="neutral">Bạn</StatusTag>}
          </div>
          <p className="break-all text-[length:var(--text-sm)] text-[var(--color-text-muted)]">{account.email}</p>
        </div>
      )
    },
    {
      key: "roles",
      header: "Vai trò tại chi nhánh",
      render: (account) => (
        <div className="flex max-w-72 flex-wrap gap-1.5">
          {roleNames(account).map((name) => (
            <span key={name} className="rounded-[var(--radius)] bg-[var(--color-surface-muted)] px-2 py-0.5 text-[length:var(--text-xs)] text-[var(--color-text)]">
              {name}
            </span>
          ))}
          {account.isDefaultClinic && <StatusTag variant="neutral">Mặc định</StatusTag>}
        </div>
      )
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (account) => {
        const locked = account.lockoutEnd && new Date(account.lockoutEnd) > new Date();
        return (
          <div className="space-y-1">
            <StatusTag variant={!account.isActive ? "neutral" : locked ? "warning" : "success"}>
              {!account.isActive ? "Đã vô hiệu hóa" : locked ? "Tạm khóa" : "Hoạt động"}
            </StatusTag>
            {locked && <p className="text-[length:var(--text-xs)] text-[var(--color-text-muted)]">Đến {formatDateTime(account.lockoutEnd!)}</p>}
          </div>
        );
      }
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      render: (account) => {
        const self = account.id === user?.id;
        return (
          <div className="flex flex-wrap justify-end gap-1.5">
            <button type="button" className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]"
              onClick={() => { setActionError(""); setDialog({ action: "view", account }); }}>
              Xem
            </button>
            <button type="button" className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]" disabled={self}
              title={self ? "Không thể tự sửa tài khoản của mình" : undefined}
              onClick={() => { setActionError(""); setDialog({ action: "edit", account }); }}>
              Sửa
            </button>
            <button type="button" className="ui-button border-[var(--color-danger)] px-2.5 py-1.5 text-[length:var(--text-xs)] text-[var(--color-danger)] hover:bg-[var(--status-danger-bg)]"
              disabled={self}
              title={self ? "Không thể tự gỡ khỏi chi nhánh" : undefined}
              onClick={() => { setActionError(""); setDialog({ action: "remove", account }); }}>
              Gỡ khỏi chi nhánh
            </button>
          </div>
        );
      }
    }
  ];

  if (!hasPermission("settings.manage")) {
    return <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Bạn chưa có quyền quản lý tài khoản nhân sự.</p>;
  }

  if (!clinicId) {
    return <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Chọn phòng khám để quản lý tài khoản nhân sự.</p>;
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-teal-800">Nhân sự chi nhánh</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Tài khoản nhân sự</h1>
          <p className="mt-2 text-sm text-slate-600">
            {clinicName ? `${clinicName} · ` : ""}Chỉ hiển thị tài khoản được phân công tại chi nhánh bạn đang làm việc.
          </p>
        </div>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <form ref={filterRef} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]" onSubmit={search}>
          <label className="space-y-1 text-sm font-medium text-slate-700">
            <span>Tên hoặc email</span>
            <input type="search" name="search" autoComplete="off" maxLength={200} className={adminField} placeholder="Tìm nhân sự…" />
          </label>
          <label className="space-y-1 text-sm font-medium text-slate-700">
            <span>Vai trò</span>
            <select name="roleId" className={adminField}>
              <option value="">Tất cả vai trò</option>
              {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium text-slate-700">
            <span>Trạng thái</span>
            <select name="isActive" className={adminField}>
              <option value="">Tất cả</option>
              <option value="true">Hoạt động</option>
              <option value="false">Vô hiệu hóa</option>
            </select>
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <button type="submit" className={adminButton}>Lọc</button>
            <button type="button" className={adminButton} onClick={clearFilters}>Xóa lọc</button>
          </div>
        </form>
      </section>

      <DataTable<ClinicStaffAccount>
        columns={columns}
        data={result?.items ?? []}
        keyExtractor={(account) => account.id}
        isLoading={!result && !error}
        error={error}
        onRetry={() => reload()}
        page={result?.page ?? 1}
        pageSize={result?.pageSize ?? 20}
        totalCount={result?.totalCount ?? 0}
        onPageChange={(page) => {
          const query = new URLSearchParams(params);
          query.set("page", String(page));
          reload(query);
        }}
        emptyTitle="Chưa có tài khoản nhân sự"
        emptyDescription="Chi nhánh này chưa có tài khoản nào được phân công."
        isFiltered={Boolean(params.get("search") || params.get("roleId") || params.get("isActive"))}
        onClearFilter={clearFilters}
        minWidth="52rem"
        density="compact"
      />

      {dialog?.action === "view" && (
        <Drawer isOpen onClose={() => setDialog(undefined)} title="Chi tiết tài khoản" description={dialog.account.fullName}>
          <dl className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2"><dt className="font-medium text-slate-900">Họ tên:</dt><dd>{dialog.account.fullName}</dd></div>
            <div className="flex flex-wrap gap-2"><dt className="font-medium text-slate-900">Email:</dt><dd className="break-all">{dialog.account.email}</dd></div>
            <div className="flex flex-wrap gap-2"><dt className="font-medium text-slate-900">Trạng thái:</dt><dd>{dialog.account.isActive ? "Hoạt động" : "Đã vô hiệu hóa"}</dd></div>
            <div className="flex flex-wrap gap-2"><dt className="font-medium text-slate-900">Vai trò tại chi nhánh:</dt><dd>{roleNames(dialog.account).join(", ")}</dd></div>
            {dialog.account.isDefaultClinic && <div className="flex flex-wrap gap-2"><dt className="font-medium text-slate-900">Chi nhánh mặc định:</dt><dd>Có</dd></div>}
          </dl>
          <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">Chỉ hiển thị vai trò và trạng thái tại chi nhánh này.</p>
          <div className="mt-5">
            <button type="button" className={adminButton} onClick={() => setDialog(undefined)}>Đóng</button>
          </div>
        </Drawer>
      )}

      {dialog?.action === "edit" && (
        <EditAccountDrawer
          account={dialog.account}
          roles={roles}
          onClose={() => setDialog(undefined)}
          onSaved={() => {
            setDialog(undefined);
            showToast("Đã cập nhật vai trò tại chi nhánh.", "success");
            reload();
          }}
        />
      )}

      {dialog?.action === "remove" && (
        <AdminActionDialog
          isOpen
          title="Gỡ tài khoản khỏi chi nhánh"
          description={`${dialog.account.fullName} · ${dialog.account.email}. Tài khoản sẽ không còn làm việc tại chi nhánh này; dữ liệu ở chi nhánh khác được giữ nguyên.`}
          confirmLabel="Gỡ khỏi chi nhánh"
          destructive
          busy={actionBusy}
          error={actionError}
          passwordLabel="Mật khẩu của bạn"
          onClose={() => setDialog(undefined)}
          onConfirm={async (input) => {
            setActionBusy(true);
            setActionError("");
            try {
              await clinicStaffService.remove(dialog.account.id, input.reason, input.password);
              setDialog(undefined);
              showToast("Đã gỡ tài khoản khỏi chi nhánh.", "success");
              reload();
            } catch (cause) {
              setActionError(cause instanceof Error ? cause.message : "Không gỡ được tài khoản khỏi chi nhánh.");
            } finally {
              setActionBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}

function EditAccountDrawer({ account, roles, onClose, onSaved }: {
  account: ClinicStaffAccount;
  roles: ClinicStaffRole[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [selected, setSelected] = useState(() => new Set(account.roleIds));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function toggle(id: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selected.size === 0) {
      setError("Chọn ít nhất một vai trò tại chi nhánh.");
      return;
    }
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      await clinicStaffService.setRoles(
        account.id,
        Array.from(selected),
        String(form.get("reason") ?? "").trim(),
        String(form.get("adminPassword") ?? "")
      );
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được vai trò.");
      setSaving(false);
    }
  }

  return (
    <Drawer isOpen onClose={onClose} title="Sửa vai trò tại chi nhánh" description={`${account.fullName} · ${account.email}`} placement="right" width="wide">
      <form className="space-y-4" onSubmit={(event) => void save(event)}>
        <fieldset disabled={saving} className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-900">Vai trò tại chi nhánh</legend>
            {roles.map((role) => (
              <label key={role.id} className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 px-3 text-sm">
                <input type="checkbox" className="size-4 accent-teal-700" checked={selected.has(role.id)} onChange={() => toggle(role.id)} />
                <span className="min-w-0">
                  <span className="block font-medium text-slate-900">{role.name}</span>
                  {role.description && <span className="block text-slate-600">{role.description}</span>}
                </span>
              </label>
            ))}
          </fieldset>
          <label className="block space-y-1 text-sm font-medium text-slate-700">
            <span>Lý do thay đổi</span>
            <textarea name="reason" required maxLength={500} rows={2} className={adminField} />
          </label>
          <label className="block space-y-1 text-sm font-medium text-slate-700">
            <span>Mật khẩu của bạn</span>
            <input name="adminPassword" required maxLength={512} type="password" autoComplete="current-password" className={adminField} />
          </label>
          {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={adminPrimary} disabled={saving}>{saving ? "Đang lưu…" : "Lưu thay đổi"}</button>
            <button type="button" className={adminButton} onClick={onClose}>Hủy</button>
          </div>
        </fieldset>
      </form>
    </Drawer>
  );
}
