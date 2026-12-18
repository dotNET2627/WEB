"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { staffAdminService, type StaffAccount, type StaffAssignment, type StaffClinic, type StaffRole } from "@/services/staff-admin-service";
import { AdminConfirmationFields, adminButton, adminField, adminPanel, adminPrimary, readAdminConfirmation } from "./controls";

export function StaffAssignmentForm({ user, roles, clinics, onClose, onSaved, embedded = false }: {
  user?: StaffAccount;
  roles: StaffRole[];
  clinics: StaffClinic[];
  onClose: () => void;
  onSaved: (message: string) => void;
  embedded?: boolean;
}) {
  const [assignments, setAssignments] = useState(() => {
    const initial = user?.assignments.length ? user.assignments : [{ clinicId: null, roleId: "" }];
    return initial.map((assignment, key) => ({ ...assignment, key }));
  });
  const nextKey = useRef(assignments.length);
  const fieldId = useId();
  const [defaultId, setDefaultId] = useState(user?.defaultClinicId ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const defaultChoices = clinics.filter((clinic) => clinic.isActive && assignments.some((item) => item.clinicId === clinic.id));

  function update(key: number, patch: Partial<StaffAssignment>) {
    setAssignments((items) => items.map((item) => item.key === key ? { ...item, ...patch } : item));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const confirmation = readAdminConfirmation(event.currentTarget, values);
    const data = {
      defaultClinicId: String(values.get("defaultClinicId") ?? ""),
      assignments: assignments.map(({ roleId, clinicId }) => ({ roleId, clinicId })),
      reason: confirmation.reason
    };
    setSaving(true);
    setError("");
    try {
      if (user) {
        await staffAdminService.saveAssignments(user.id, data, confirmation.password);
        onSaved("Đã lưu phân quyền theo chi nhánh.");
      } else {
        await staffAdminService.createStaff({
          ...data,
          phone: String(values.get("phone") ?? ""),
          address: String(values.get("address") ?? ""),
          email: String(values.get("email") ?? ""),
          fullName: String(values.get("fullName") ?? ""),
          password: String(values.get("password") ?? "")
        }, confirmation.password);
        onSaved("Đã tạo tài khoản nhân sự.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được tài khoản.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={embedded ? "space-y-4" : adminPanel} onSubmit={(event) => void save(event)}>
      <fieldset className="space-y-4" disabled={saving}>
        <legend className={embedded ? "sr-only" : "mb-2 text-lg font-semibold"}>{user ? "Phân quyền theo chi nhánh" : "Tạo tài khoản nhân sự"}</legend>
        {user ? <p>{user.fullName} · {user.email}</p> : (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium"><span>Họ và tên</span><input className={adminField} required maxLength={120} name="fullName" autoComplete="off" /></label>
            <label className="space-y-1 text-sm font-medium"><span>Email nhân viên</span><input className={adminField} required maxLength={254} type="email" name="email" autoComplete="off" /></label>
            <label className="space-y-1 text-sm font-medium"><span>Số điện thoại</span><input className={adminField} name="phone" type="tel" maxLength={30} /></label>
            <label className="space-y-1 text-sm font-medium"><span>Địa chỉ</span><input className={adminField} name="address" maxLength={250} /></label>
            <label className="space-y-1 text-sm font-medium"><span>Mật khẩu ban đầu</span><input className={adminField} required minLength={12} maxLength={128} type="password" name="password" autoComplete="new-password" /></label>
          </div>
        )}
        {assignments.map((item, index) => (
          <fieldset key={item.key} className="grid gap-3 rounded-[var(--radius)] border border-[var(--color-border)] p-3 sm:grid-cols-2">
            <legend className="px-1 text-sm font-semibold">Phân công {index + 1}</legend>
            <div className="space-y-1 text-sm font-medium">
              <label htmlFor={`${fieldId}-clinic-${item.key}`}>Chi nhánh</label>
              <select id={`${fieldId}-clinic-${item.key}`} className={adminField} required value={item.clinicId ?? ""} onChange={(event) => update(item.key, { clinicId: event.target.value || null })}>
                <option value="">Chọn chi nhánh</option>
                {clinics.filter((clinic) => clinic.isActive || clinic.id === item.clinicId).map((clinic) =>
                  <option key={clinic.id} value={clinic.id} disabled={!clinic.isActive}>{clinic.name}{!clinic.isActive && " (ngừng hoạt động)"}</option>)}
              </select>
            </div>
            <div className="space-y-1 text-sm font-medium">
              <label htmlFor={`${fieldId}-role-${item.key}`}>Vai trò</label>
              <select id={`${fieldId}-role-${item.key}`} className={adminField} required value={item.roleId} onChange={(event) => update(item.key, { roleId: event.target.value })}>
                <option value="">Chọn vai trò</option>
                {roles.map((role) => <option key={role.id} value={role.id}>{role.description ?? role.name}</option>)}
              </select>
            </div>
            {assignments.length > 1 && <button type="button" className={`${adminButton} w-fit`}
              onClick={() => setAssignments((items) => items.filter((entry) => entry.key !== item.key))}>Bỏ phân công {index + 1}</button>}
          </fieldset>
        ))}
        <button type="button" className={adminButton} disabled={assignments.length >= 50} onClick={() => {
          const key = nextKey.current++;
          setAssignments((items) => [...items, { key, roleId: "", clinicId: null }]);
        }}>Thêm phân công</button>
        <div className="space-y-1 text-sm font-medium">
          <label htmlFor={`${fieldId}-default`}>Chi nhánh mặc định</label>
          <select id={`${fieldId}-default`} className={adminField} name="defaultClinicId" required
            value={defaultChoices.some((clinic) => clinic.id === defaultId) ? defaultId : defaultChoices.length === 1 ? defaultChoices[0].id : ""}
            onChange={(event) => setDefaultId(event.target.value)}>
            <option value="">Chọn chi nhánh mặc định</option>
            {defaultChoices.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
          </select>
        </div>
        <AdminConfirmationFields />
        {error && <p role="alert" className="text-red-800">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={adminPrimary}>{saving ? "Đang lưu…" : user ? "Lưu phân quyền" : "Tạo tài khoản"}</button>
          <button type="button" className={adminButton} onClick={onClose}>Quay lại</button>
        </div>
      </fieldset>
    </form>
  );
}
