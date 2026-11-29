"use client";

import { useEffect, useState, type FormEvent } from "react";
import { staffAdminService, type StaffRole } from "@/services/staff-admin-service";
import { AdminConfirmationFields, adminField, adminPanel, adminPrimary, readAdminConfirmation } from "@/features/staff-admin/controls";

export default function AdminRolesPage() {
  const [data, setData] = useState<{ roles: StaffRole[]; permissions: string[] }>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    staffAdminService.listRoles(controller.signal).then((result) => {
      if (!controller.signal.aborted) setData(result);
    }).catch((cause: Error) => {
      if (!controller.signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  }, [revision]);

  const role = data?.roles.find((item) => item.id === selected) ?? (selected ? undefined : data?.roles[0]);
  const creating = selected === "new";

  function reload() {
    setError("");
    setData(undefined);
    setRevision((value) => value + 1);
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Vai trò và phân quyền</h1>
        {data && !creating && <button type="button" className={adminPrimary} onClick={() => { setSelected("new"); setNotice(""); }}>Tạo vai trò</button>}
      </header>
      {notice && <p role="status" className="text-emerald-300">{notice}</p>}
      {error && <p role="alert" className="text-red-300">{error} <button type="button" className="underline" onClick={reload}>Thử lại</button></p>}
      {!data && !error && <p role="status">Đang tải vai trò…</p>}
      {data && (
        <div className="grid gap-4 lg:grid-cols-[minmax(12rem,1fr)_minmax(0,3fr)]">
          <section className={`${adminPanel} self-start`}>
            <h2 className="mb-2 font-semibold">Danh sách vai trò</h2>
            <ul className="space-y-1">
              {data.roles.map((item) => (
                <li key={item.id}>
                  <button type="button" aria-pressed={item.id === role?.id} className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-800 aria-pressed:bg-indigo-950"
                    onClick={() => { setSelected(item.id); setNotice(""); }}>
                    <span className="block font-semibold">{item.name}</span>
                    {item.isSystem && <span className="text-xs text-slate-400">Vai trò hệ thống</span>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
          {(role || creating) && (
            <RoleForm key={role?.id ?? "new"} role={role} permissions={data.permissions}
              onSaved={(id) => {
                setSelected(id);
                setNotice("Đã lưu quyền hạn của vai trò.");
                reload();
              }} />
          )}
        </div>
      )}
    </div>
  );
}

function RoleForm({ role, permissions, onSaved }: { role?: StaffRole; permissions: string[]; onSaved: (id: string) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState(() => new Set(role?.permissions));
  const modules = Array.from(new Set(permissions.map((permission) => permission.split(".")[0])));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const confirmation = readAdminConfirmation(event.currentTarget, values);
    const data = { permissions: Array.from(checked), reason: confirmation.reason };
    setSaving(true);
    setError("");
    try {
      if (role) {
        await staffAdminService.updateRole(role.id, data, confirmation.password);
        onSaved(role.id);
      } else {
        const created = await staffAdminService.createRole({
          ...data,
          name: String(values.get("name") ?? ""),
          description: String(values.get("description") ?? "")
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
    <form className={adminPanel} onSubmit={(event) => void save(event)}>
      <fieldset className="space-y-4" disabled={saving}>
        <legend className="mb-2 text-lg font-semibold">{role?.name ?? "Tạo vai trò"}</legend>
        {role?.description && <p className="text-sm text-slate-300">{role.description}</p>}
        {!role && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium"><span>Mã vai trò</span><input className={adminField} name="name" required pattern="[a-z][a-z0-9\-]{1,59}" placeholder="duoc-si" maxLength={60} /></label>
            <label className="space-y-1 text-sm font-medium"><span>Mô tả vai trò</span><input className={adminField} name="description" maxLength={200} /></label>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {modules.map((module) => (
            <fieldset key={module} disabled={role?.isSystem} className="space-y-1 rounded-lg border border-slate-700 p-3">
              <legend className="px-1 text-sm font-semibold">{module}</legend>
              {permissions.filter((permission) => permission.startsWith(module + ".")).map((permission) => (
                <label key={permission} className="flex items-center gap-2 text-sm text-slate-300">
                  <input type="checkbox" checked={checked.has(permission)} onChange={(event) => {
                    const enabled = event.target.checked;
                    setChecked((previous) => {
                      const next = new Set(previous);
                      if (enabled) next.add(permission);
                      else next.delete(permission);
                      return next;
                    });
                  }} />
                  {permission}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        {!role?.isSystem && (
          <>
            <AdminConfirmationFields />
            {error && <p role="alert" className="text-red-300">{error}</p>}
            <button type="submit" className={adminPrimary}>{saving ? "Đang lưu…" : "Lưu vai trò"}</button>
          </>
        )}
      </fieldset>
    </form>
  );
}
