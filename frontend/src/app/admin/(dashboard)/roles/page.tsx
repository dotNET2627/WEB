"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { staffAdminService, type StaffRole } from "@/services/staff-admin-service";
import { AdminActionDialog, AdminAlert, AdminPageHeader, AdminPanel } from "@/components/admin/admin-ui";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { StatusTag } from "@/components/ui/status-tag";
import { useToast } from "@/components/ui/toast";
import {
  AdminConfirmationFields,
  adminField,
  adminPrimary,
  readAdminConfirmation
} from "@/features/staff-admin/controls";
import { groupPermissions } from "@/features/staff-admin/permission-catalog";

const pageSize = 10;

export default function AdminRolesPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<{ roles: StaffRole[]; permissions: string[] }>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState<{ role?: StaffRole }>();
  const [deleting, setDeleting] = useState<StaffRole>();
  const [deleteError, setDeleteError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    staffAdminService.listRoles(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
          setError("");
        }
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [revision]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return data?.roles ?? [];
    return (data?.roles ?? []).filter((role) =>
      role.name.toLowerCase().includes(term) ||
      (role.description ?? "").toLowerCase().includes(term));
  }, [data, search]);

  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);

  function reload(message?: string) {
    if (message) showToast(message, "success");
    setData(undefined);
    setError("");
    setRevision((value) => value + 1);
  }

  const columns: Column<StaffRole>[] = [
    {
      key: "role",
      header: "Vai trò",
      render: (role) => (
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-[var(--color-text)]">{role.name}</p>
            {role.isSystem && <StatusTag variant="neutral">Hệ thống</StatusTag>}
          </div>
          <p className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">{role.description || "Chưa có mô tả"}</p>
        </div>
      )
    },
    {
      key: "permissions",
      header: "Quyền hạn",
      render: (role) => (
        <span className="text-[length:var(--text-sm)] tabular-nums text-[var(--color-text-muted)]">
          {role.permissions.length}/{data?.permissions.length ?? 0} quyền
        </span>
      )
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      render: (role) => role.name.toLowerCase() === "superadmin" ? (
        <span className="text-[length:var(--text-xs)] text-[var(--color-text-muted)]">Được bảo vệ</span>
      ) : (
        <div className="flex flex-wrap justify-end gap-1.5" onClick={(event) => event.stopPropagation()}>
          <button type="button" className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]" onClick={() => setEdit({ role })}>Sửa</button>
          <button type="button" className="ui-button border-[var(--color-danger)] px-2.5 py-1.5 text-[length:var(--text-xs)] text-[var(--color-danger)] hover:bg-[var(--status-danger-bg)]" onClick={() => { setDeleteError(""); setDeleting(role); }}>Xóa</button>
        </div>
      )
    }
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Kiểm soát truy cập"
        title="Vai trò và phân quyền"
        description="Quản lý vai trò và tập quyền hạn đi kèm. Chọn một vai trò trong danh sách để chỉnh sửa tên và quyền hạn."
        actions={data ? (
          <button type="button" className="ui-button-primary" onClick={() => setEdit({})}>
            <Plus size={16} aria-hidden="true" /> Tạo vai trò
          </button>
        ) : undefined}
      />

      {error && <AdminAlert tone="danger" action={<button type="button" className="ui-button" onClick={() => reload()}>Thử lại</button>}>{error}</AdminAlert>}

      <AdminPanel padding="compact">
        <label className="block max-w-md space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
          <span>Tìm vai trò</span>
          <input type="search" className={adminField} value={search} maxLength={200} autoComplete="off" placeholder="Tên hoặc mô tả vai trò" onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        </label>
      </AdminPanel>

      <DataTable<StaffRole>
        columns={columns}
        data={visible}
        keyExtractor={(role) => role.id}
        isLoading={!data && !error}
        error={error}
        onRetry={() => reload()}
        onRowClick={(role) => setEdit({ role })}
        page={page}
        pageSize={pageSize}
        totalCount={filtered.length}
        onPageChange={setPage}
        emptyTitle="Chưa có vai trò tùy chỉnh"
        emptyDescription="Tạo vai trò đầu tiên để cấp quyền theo nhu cầu."
        isFiltered={Boolean(search.trim())}
        onClearFilter={() => { setSearch(""); setPage(1); }}
        minWidth="44rem"
        emptyAction={data ? <button type="button" className={adminPrimary} onClick={() => setEdit({})}>Tạo vai trò</button> : undefined}
      />

      {edit && data && (
        <Drawer
          isOpen
          onClose={() => setEdit(undefined)}
          title={edit.role ? "Chỉnh sửa vai trò" : "Tạo vai trò"}
          description={edit.role ? `Cập nhật tên và quyền hạn của "${edit.role.name}".` : "Đặt mã, mô tả và chọn quyền cho vai trò."}
          placement="right"
          width="wide"
        >
          <RoleEditor
            key={edit.role?.id ?? "new"}
            role={edit.role}
            permissions={data.permissions}
            onCancel={() => setEdit(undefined)}
            onSaved={(message) => { setEdit(undefined); reload(message); }}
          />
        </Drawer>
      )}

      {deleting && (
        <AdminActionDialog
          isOpen
          title="Xóa vai trò"
          description={`${deleting.name}${deleting.description ? ` · ${deleting.description}` : ""}`}
          confirmLabel="Xóa vai trò"
          destructive
          busy={busy}
          error={deleteError}
          onClose={() => setDeleting(undefined)}
          onConfirm={async ({ reason, password }) => {
            setBusy(true);
            setDeleteError("");
            try {
              await staffAdminService.deleteRole(deleting.id, reason, password);
              setDeleting(undefined);
              reload("Đã xóa vai trò.");
            } catch (cause) {
              setDeleteError(cause instanceof Error ? cause.message : "Không xóa được vai trò.");
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}

function RoleEditor({ role, permissions, onSaved, onCancel }: {
  role?: StaffRole;
  permissions: string[];
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState(() => new Set(role?.permissions ?? []));
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const modules = groupPermissions(permissions);
  const readOnly = role?.name.toLowerCase() === "superadmin";

  function toggle(key: string, enabled: boolean) {
    setChecked((previous) => {
      const next = new Set(previous);
      if (enabled) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const confirmation = readAdminConfirmation(form, values);
    const payload = {
      name: name.trim(),
      description: description.trim(),
      permissions: Array.from(checked),
      reason: confirmation.reason
    };
    setSaving(true);
    setError("");
    try {
      if (role) await staffAdminService.updateRole(role.id, payload, confirmation.password);
      else await staffAdminService.createRole(payload, confirmation.password);
      onSaved(role ? "Đã lưu vai trò." : "Đã tạo vai trò.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được vai trò.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={(event) => void save(event)}>
      <fieldset className="space-y-5" disabled={saving}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[18px] font-semibold text-[var(--color-text)]">{role?.name ?? "Vai trò mới"}</h2>
              {role?.isSystem && <StatusTag variant="neutral">Hệ thống</StatusTag>}
            </div>
            <p className="mt-1 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">Quyền hạn quyết định nhân sự mang vai trò này được làm gì.</p>
          </div>
          <p className="text-[length:var(--text-sm)] tabular-nums text-[var(--color-text-muted)]">Đã chọn {checked.size}/{permissions.length}</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Mã vai trò</span>
            <input className={adminField} name="name" autoComplete="off" spellCheck={false} value={name} onChange={(event) => setName(event.target.value)} required pattern={role?.isSystem ? "[A-Za-z][A-Za-z0-9\\-]{1,59}" : "[a-z][a-z0-9\\-]{1,59}"} placeholder="duoc-si" maxLength={60} disabled={readOnly} />
            <span className="block text-[length:var(--text-xs)] font-normal text-[var(--color-text-muted)]">Chữ thường, không dấu, dùng dấu gạch ngang.</span>
          </label>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Mô tả vai trò</span>
            <input className={adminField} name="description" autoComplete="off" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={200} disabled={readOnly} />
          </label>
        </div>

        {readOnly && <AdminAlert tone="info">Vai trò SuperAdmin không thể sửa. Tạo vai trò mới nếu cần bộ quyền khác.</AdminAlert>}

        <div className="grid gap-3 xl:grid-cols-2">
          {modules.map((module) => {
            const all = module.items.every((item) => checked.has(item.key));
            const count = module.items.filter((item) => checked.has(item.key)).length;
            return (
              <fieldset key={module.module} className="space-y-2 rounded-[var(--radius)] border border-[var(--color-border)] p-4">
                <legend className="px-1 text-[length:var(--text-sm)] font-semibold text-[var(--color-text)]">{module.label}</legend>
                <label className="flex items-center justify-between gap-3 border-b border-[var(--color-border)] pb-2 text-[length:var(--text-xs)] text-[var(--color-text-muted)]">
                  <span>Chọn tất cả</span>
                  <span className="tabular-nums">{count}/{module.items.length}</span>
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--color-primary)]"
                    checked={all}
                    disabled={readOnly}
                    aria-label={`Chọn tất cả ${module.label}`}
                    onChange={(event) => {
                      setChecked((previous) => {
                        const next = new Set(previous);
                        for (const item of module.items) {
                          if (event.target.checked) next.add(item.key);
                          else next.delete(item.key);
                        }
                        return next;
                      });
                    }}
                  />
                </label>
                <div className="space-y-2">
                  {module.items.map((item) => (
                    <label key={item.key} className="flex items-start gap-2 text-[length:var(--text-sm)] text-[var(--color-text)]">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 accent-[var(--color-primary)]"
                        checked={checked.has(item.key)}
                        disabled={readOnly}
                        onChange={(event) => toggle(item.key, event.target.checked)}
                        title={item.key}
                      />
                      <span className="min-w-0">
                        <span className="font-medium">{item.label}</span>
                        {item.description && <span className="mt-0.5 block text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{item.description}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}
        </div>

        {!readOnly && (
          <div className="sticky bottom-0 z-10 space-y-3 border-t border-[var(--color-border)] bg-[var(--color-surface)] pt-4">
            <AdminConfirmationFields />
            {error && <AdminAlert tone="danger">{error}</AdminAlert>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="ui-button" onClick={onCancel} disabled={saving}>Hủy bỏ</button>
              <button type="submit" className={adminPrimary}>{saving ? "Đang lưu…" : role ? "Lưu vai trò" : "Tạo vai trò"}</button>
            </div>
          </div>
        )}
        {readOnly && (
          <div className="flex justify-end">
            <button type="button" className="ui-button" onClick={onCancel}>Đóng</button>
          </div>
        )}
      </fieldset>
    </form>
  );
}
