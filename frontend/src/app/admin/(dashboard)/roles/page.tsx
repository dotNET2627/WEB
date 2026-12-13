"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { staffAdminService, type StaffRole } from "@/services/staff-admin-service";
import { AdminAlert, AdminPageHeader, AdminPanel } from "@/components/admin/admin-ui";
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

export default function AdminRolesPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<{ roles: StaffRole[]; permissions: string[] }>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState("");
  const [creating, setCreating] = useState(false);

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

  const role = data?.roles.find((item) => item.id === selected) ?? data?.roles[0];

  function reload(id?: string) {
    setError("");
    setData(undefined);
    if (id) setSelected(id);
    setRevision((value) => value + 1);
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Kiểm soát truy cập"
        title="Vai trò và phân quyền"
        description="Quyết định vai trò nào được làm gì. Vai trò hệ thống được khóa để bảo toàn quyền mặc định."
        actions={data && !creating ? (
          <button type="button" className="ui-button-primary" onClick={() => { setCreating(true); setSelected(""); }}>
            <Plus size={16} aria-hidden="true" /> Tạo vai trò
          </button>
        ) : undefined}
      />

      {error && <AdminAlert tone="danger" action={<button type="button" className="ui-button" onClick={() => reload()}>Thử lại</button>}>{error}</AdminAlert>}

      {!data && !error && (
        <div className="grid gap-4 lg:grid-cols-[minmax(15rem,1fr)_minmax(0,3fr)]">
          <div className="h-64 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse" />
          <div className="h-96 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse" />
        </div>
      )}

      {data && (
        <div className="grid gap-4 lg:grid-cols-[minmax(15rem,1fr)_minmax(0,3fr)]">
          <AdminPanel title="Danh sách vai trò" padding="compact" className="self-start">
            <ul className="space-y-1">
              {data.roles.map((item) => {
                const active = !creating && item.id === role?.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-pressed={active}
                      className={
                        active
                          ? "w-full rounded-[var(--radius)] bg-[var(--color-primary-soft)] px-3 py-2.5 text-left text-[var(--text-sm)] text-[var(--color-primary)]"
                          : "w-full rounded-[var(--radius)] px-3 py-2.5 text-left text-[var(--text-sm)] text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]"
                      }
                      onClick={() => { setCreating(false); setSelected(item.id); }}
                    >
                      <span className="block font-semibold">{item.name}</span>
                      {item.description && <span className="mt-0.5 block text-[var(--text-xs)] text-[var(--color-text-muted)]">{item.description}</span>}
                      {item.isSystem && <span className="mt-1 inline-block"><StatusTag variant="neutral">Vai trò hệ thống</StatusTag></span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {data.roles.length === 0 && (
              <div className="mt-2 space-y-3 text-[var(--text-sm)] text-[var(--color-text-muted)]">
                <p>Chưa có vai trò tùy chỉnh. Tạo vai trò đầu tiên để cấp quyền theo nhu cầu.</p>
                <button type="button" className={adminPrimary} onClick={() => setCreating(true)}>Tạo vai trò</button>
              </div>
            )}
          </AdminPanel>

          {role ? (
            <RoleEditor
              key={role.id}
              role={role}
              permissions={data.permissions}
              onSaved={(id) => { showToast("Đã lưu quyền hạn của vai trò.", "success"); reload(id); }}
            />
          ) : (
            <AdminPanel>
              <p className="text-[var(--text-sm)] text-[var(--color-text-muted)]">Chọn một vai trò để xem và chỉnh quyền.</p>
            </AdminPanel>
          )}
        </div>
      )}

      {creating && data && (
        <Drawer
          isOpen
          onClose={() => setCreating(false)}
          title="Tạo vai trò"
          description="Đặt mã và mô tả ngắn, sau đó chọn quyền cho vai trò."
          placement="right"
          width="wide"
        >
          <RoleEditor
            key="new"
            permissions={data.permissions}
            onCancel={() => setCreating(false)}
            onSaved={(id) => { setCreating(false); showToast("Đã tạo vai trò.", "success"); reload(id); }}
          />
        </Drawer>
      )}
    </div>
  );
}

function RoleEditor({ role, permissions, onSaved, onCancel }: {
  role?: StaffRole;
  permissions: string[];
  onSaved: (id: string) => void;
  onCancel?: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState(() => new Set(role?.permissions ?? []));
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const modules = groupPermissions(permissions);
  const readOnly = Boolean(role?.isSystem);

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
    const payload = { permissions: Array.from(checked), reason: confirmation.reason };
    setSaving(true);
    setError("");
    try {
      if (role) {
        await staffAdminService.updateRole(role.id, payload, confirmation.password);
        onSaved(role.id);
      } else {
        const created = await staffAdminService.createRole({
          ...payload,
          name: name.trim(),
          description: description.trim()
        }, confirmation.password);
        onSaved(created.id);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được vai trò.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={role ? "rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5" : "space-y-5"} onSubmit={(event) => void save(event)}>
      <fieldset className="space-y-5" disabled={saving}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[18px] font-semibold text-[var(--color-text)]">{role?.name ?? "Tạo vai trò"}</h2>
              {role?.isSystem && <StatusTag variant="neutral">Hệ thống</StatusTag>}
            </div>
            <p className="mt-1 text-[var(--text-sm)] text-[var(--color-text-muted)]">
              {role?.description ?? "Đặt mã và mô tả ngắn, sau đó chọn quyền cho vai trò."}
            </p>
          </div>
          <p className="text-[var(--text-sm)] tabular-nums text-[var(--color-text-muted)]">Đã chọn {checked.size}/{permissions.length}</p>
        </div>

        {!role && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-[var(--text-sm)] font-medium text-[var(--color-text)]">
              <span>Mã vai trò</span>
              <input className={adminField} name="name" autoComplete="off" spellCheck={false} value={name} onChange={(event) => setName(event.target.value)} required pattern="[a-z][a-z0-9\-]{1,59}" placeholder="duoc-si" maxLength={60} />
            </label>
            <label className="space-y-1 text-[var(--text-sm)] font-medium text-[var(--color-text)]">
              <span>Mô tả vai trò</span>
              <input className={adminField} name="description" autoComplete="off" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={200} />
            </label>
          </div>
        )}

        {readOnly && <AdminAlert tone="info">Vai trò hệ thống không thể sửa quyền. Tạo vai trò mới nếu cần bộ quyền khác.</AdminAlert>}

        <div className="grid gap-3 xl:grid-cols-2">
          {modules.map((module) => {
            const all = module.items.every((item) => checked.has(item.key));
            const count = module.items.filter((item) => checked.has(item.key)).length;
            return (
              <fieldset key={module.module} className="space-y-2 rounded-[var(--radius)] border border-[var(--color-border)] p-4">
                <legend className="px-1 text-[var(--text-sm)] font-semibold text-[var(--color-text)]">{module.label}</legend>
                <label className="flex items-center justify-between gap-3 border-b border-[var(--color-border)] pb-2 text-[var(--text-xs)] text-[var(--color-text-muted)]">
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
                    <label key={item.key} className="flex items-start gap-2 text-[var(--text-sm)] text-[var(--color-text)]">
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
                        {item.description && <span className="mt-0.5 block text-[var(--text-xs)] text-[var(--color-text-muted)]">{item.description}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}
        </div>

        {!readOnly && (
          <div className={role ? "sticky bottom-0 z-10 space-y-3 border-t border-[var(--color-border)] bg-[var(--color-surface)] pt-4" : "space-y-3 border-t border-[var(--color-border)] pt-4"}>
            <AdminConfirmationFields />
            {error && <AdminAlert tone="danger">{error}</AdminAlert>}
            <div className="flex flex-wrap justify-end gap-2">
              {onCancel && <button type="button" className="ui-button" onClick={onCancel} disabled={saving}>Hủy bỏ</button>}
              <button type="submit" className={adminPrimary}>{saving ? "Đang lưu…" : role ? "Lưu quyền hạn" : "Tạo vai trò"}</button>
            </div>
          </div>
        )}
      </fieldset>
    </form>
  );
}
