"use client";

import { useEffect, useState, type FormEvent } from "react";
import { formatDateTime } from "@/lib/format";
import { staffAdminService, type StaffAccount, type StaffClinic, type StaffRole } from "@/services/staff-admin-service";
import type { PagedResponse } from "@/types/api";
import { AdminConfirmationFields, AdminPagination, adminButton, adminField, adminPanel, adminPrimary, readAdminConfirmation } from "./controls";
import { StaffAssignmentForm } from "./StaffAssignmentForm";

type Edit = { action: "assign" | "status" | "unlock"; user: StaffAccount } | { action: "create" };

export function StaffUsers() {
  const [lookups, setLookups] = useState<{ roles: StaffRole[]; clinics: StaffClinic[] }>();
  const [lookupsError, setLookupsError] = useState("");
  const [result, setResult] = useState<PagedResponse<StaffAccount>>();
  const [params, setParams] = useState(new URLSearchParams());
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<Edit>();
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([staffAdminService.listRoles(controller.signal), staffAdminService.staffClinics(controller.signal)])
      .then(([data, clinics]) => {
        if (!controller.signal.aborted) setLookups({ roles: data.roles, clinics });
      }).catch((cause: Error) => {
        if (!controller.signal.aborted) setLookupsError(cause.message);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    staffAdminService.listStaff(params, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch((cause: Error) => {
      if (!controller.signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  }, [params, revision]);

  function reload(query?: URLSearchParams) {
    setResult(undefined);
    setError("");
    if (query) setParams(query);
    else setRevision((value) => value + 1);
  }

  function saved(message: string) {
    setEdit(undefined);
    setNotice(message);
    reload();
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string" && value.trim()) query.set(key, value.trim());
    }
    reload(query);
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Tài khoản nhân sự</h1>
        {lookups && !edit && <button type="button" className={adminPrimary} onClick={() => setEdit({ action: "create" })}>Tạo tài khoản</button>}
      </header>
      {lookupsError && <p role="alert" className="text-red-800">{lookupsError}</p>}
      {notice && <p role="status" className="text-emerald-800">{notice}</p>}
      {edit && lookups && (edit.action === "assign" || edit.action === "create") && (
        <StaffAssignmentForm
          user={edit.action === "assign" ? edit.user : undefined}
          roles={lookups.roles.filter((role) => role.name.toLowerCase() !== "superadmin")}
          clinics={lookups.clinics}
          onClose={() => setEdit(undefined)}
          onSaved={saved}
        />
      )}
      {edit && (edit.action === "status" || edit.action === "unlock") && (
        <AccountStatusForm action={edit.action} user={edit.user} onClose={() => setEdit(undefined)} onSaved={saved} />
      )}
      {!edit && (
        <>
          <form className={`${adminPanel} grid gap-3 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_auto] xl:items-end`} onSubmit={search}>
            <label className="space-y-1 text-sm font-medium"><span>Tên hoặc email</span><input type="search" name="search" maxLength={200} className={adminField} /></label>
            <label className="space-y-1 text-sm font-medium">
              <span>Chi nhánh</span>
              <select name="clinicId" className={adminField}>
                <option value="">Tất cả chi nhánh</option>
                {lookups?.clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium">
              <span>Vai trò</span>
              <select name="roleId" className={adminField}>
                <option value="">Tất cả vai trò</option>
                {lookups?.roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-sm font-medium">
              <span>Trạng thái</span>
              <select name="isActive" className={adminField}>
                <option value="">Tất cả</option>
                <option value="true">Hoạt động</option>
                <option value="false">Vô hiệu hóa</option>
              </select>
            </label>
            <button type="submit" className={adminButton}>Lọc</button>
          </form>
          {error && <p role="alert" className="text-red-800">{error} <button type="button" className="underline" onClick={() => reload()}>Thử lại</button></p>}
          {!result && !error && <p role="status">Đang tải tài khoản…</p>}
          {result && (
            <section className={`${adminPanel} space-y-4`}>
              {result.items.length === 0 && <p className="text-sm text-slate-800">Không tìm thấy tài khoản.</p>}
              <ul className="divide-y divide-slate-200">
                {result.items.map((user) => (
                  <li key={user.id} className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0">
                    <div className="min-w-0 space-y-1">
                      <p className="font-semibold">{user.fullName}</p>
                      <p className="break-words text-sm text-slate-800">{user.email}</p>
                      <p className={`text-sm ${user.isActive ? "text-emerald-800" : "text-red-800"}`}>{user.isActive ? "Hoạt động" : "Đã vô hiệu hóa"}</p>
                      {user.lockoutEnd && new Date(user.lockoutEnd) > new Date() && <p className="text-sm text-amber-800">Tạm khóa đến {formatDateTime(user.lockoutEnd)}</p>}
                      <ul className="text-sm text-slate-800">
                        {user.assignments.map((item) => (
                          <li key={`${item.roleId}-${item.clinicId}`}>
                            {lookups?.roles.find((role) => role.id === item.roleId)?.name ?? item.roleId}
                            {" · "}
                            {item.clinicId ? lookups?.clinics.find((clinic) => clinic.id === item.clinicId)?.name ?? item.clinicId : "Toàn hệ thống"}
                            {item.clinicId && item.clinicId === user.defaultClinicId && " (mặc định)"}
                          </li>
                        ))}
                      </ul>
                    </div>
                    {!user.isSystemAccount && lookups && (
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={adminButton} onClick={() => setEdit({ action: "assign", user })}>Phân quyền</button>
                        <button type="button" className={adminButton} onClick={() => setEdit({ action: "status", user })}>{user.isActive ? "Vô hiệu hóa" : "Kích hoạt"}</button>
                        {user.lockoutEnd && <button type="button" className={adminButton} onClick={() => setEdit({ action: "unlock", user })}>Mở khóa</button>}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <AdminPagination result={result} onPage={(page) => {
                const query = new URLSearchParams(params);
                query.set("page", String(page));
                reload(query);
              }} />
            </section>
          )}
        </>
      )}
    </div>
  );
}

function AccountStatusForm({ action, user, onClose, onSaved }: {
  action: "status" | "unlock";
  user: StaffAccount;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const title = action === "unlock" ? "Mở khóa đăng nhập" : user.isActive ? "Vô hiệu hóa tài khoản" : "Kích hoạt tài khoản";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const confirmation = readAdminConfirmation(event.currentTarget, new FormData(event.currentTarget));
    setSaving(true);
    setError("");
    try {
      if (action === "unlock") await staffAdminService.unlock(user.id, confirmation.reason, confirmation.password);
      else await staffAdminService.setStatus(user.id, !user.isActive, confirmation.reason, confirmation.password);
      onSaved("Đã cập nhật trạng thái tài khoản.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không cập nhật được tài khoản.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={adminPanel} onSubmit={(event) => void submit(event)}>
      <fieldset className="space-y-4" disabled={saving}>
        <legend className="mb-2 text-lg font-semibold">{title}</legend>
        <p>{user.fullName} · {user.email}</p>
        {action === "status" && user.isActive && <p className="text-sm text-amber-800">Các phiên đang hoạt động của tài khoản sẽ mất hiệu lực.</p>}
        <AdminConfirmationFields />
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={adminPrimary}>{saving ? "Đang cập nhật…" : title}</button>
          <button type="button" className={adminButton} onClick={onClose}>Quay lại</button>
        </div>
      </fieldset>
    </form>
  );
}
