"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Ban, Filter, KeyRound, Link2, List, LockKeyhole, Pencil, Plus, Power } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { readAdminPreferences, useAdminPreferences } from "@/lib/admin-preferences";
import { staffAdminService, type StaffAccount, type StaffClinic, type StaffRole } from "@/services/staff-admin-service";
import type { PagedResponse } from "@/types/api";
import { AdminActionDialog, AdminAlert } from "@/components/admin/admin-ui";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { StatusTag } from "@/components/ui/status-tag";
import { useToast } from "@/components/ui/toast";
import { AdminConfirmationFields, readAdminConfirmation, adminButton, adminField, adminPrimary } from "./controls";
import { StaffAssignmentForm } from "./StaffAssignmentForm";

type Edit =
  | { action: "assign" | "profile" | "status" | "unlock"; user: StaffAccount }
  | { action: "create" };

export function StaffUsers() {
  const { showToast } = useToast();
  const preferences = useAdminPreferences();
  const filterRef = useRef<HTMLFormElement>(null);
  const [lookups, setLookups] = useState<{ roles: StaffRole[]; clinics: StaffClinic[] }>();
  const [lookupsError, setLookupsError] = useState("");
  const [result, setResult] = useState<PagedResponse<StaffAccount>>();
  const [params, setParams] = useState(() => new URLSearchParams({ pageSize: String(readAdminPreferences().pageSize) }));
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<Edit>();
  const [loginLink, setLoginLink] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([staffAdminService.listRoles(controller.signal), staffAdminService.staffClinics(controller.signal)])
      .then(([data, clinics]) => {
        if (!controller.signal.aborted) setLookups({ roles: data.roles, clinics });
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setLookupsError(cause.message);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    staffAdminService.listStaff(params, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult(data);
          setError("");
        }
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [params, revision]);

  const reload = useCallback((query?: URLSearchParams) => {
    setResult(undefined);
    setError("");
    if (query) setParams(query);
    else setRevision((value) => value + 1);
  }, []);

  function saved(message: string) {
    setEdit(undefined);
    setActionError("");
    showToast(message, "success");
    reload();
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === "string" && value.trim()) query.set(key, value.trim());
    }
    query.set("pageSize", String(preferences.pageSize));
    reload(query);
  }

  function clearFilters() {
    filterRef.current?.reset();
    reload(new URLSearchParams({ pageSize: String(preferences.pageSize) }));
  }

  async function copyLoginLink() {
    const url = new URL("/dental/login", window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Đã sao chép liên kết đăng nhập nhân viên.", "success");
    } catch {
      setLoginLink(url);
    }
  }

  const columns: Column<StaffAccount>[] = useMemo(
    () => [
      {
        key: "staff",
        header: "Nhân viên",
        render: (user) => (
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 font-semibold text-teal-800">
              {user.fullName.split(/\s+/).filter(Boolean).slice(-2).map(word => word[0]).join("").toUpperCase()}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold">{user.fullName}</p>
                {user.isSystemAccount && <StatusTag variant="neutral">Hệ thống</StatusTag>}
              </div>
              <p className="text-sm text-slate-600">{user.phone || "—"}</p>
            </div>
          </div>
        )
      },
      { key: "email", header: "Tên tài khoản", render: user => <span className="break-all">{user.email}</span> },
      { key: "address", header: "Địa chỉ", render: user => user.address || "—" },
      {
        key: "assignments",
        header: "Chức vụ",
        render: (user) => <Assignments user={user} lookups={lookups} />
      },
      {
        key: "status",
        header: "Trạng thái",
        render: (user) => {
          const locked = user.lockoutEnd && new Date(user.lockoutEnd) > new Date();
          return (
            <div className="space-y-1">
              <StatusTag variant={!user.isActive ? "neutral" : locked ? "warning" : "success"}>
                {!user.isActive ? "Đã vô hiệu hóa" : locked ? "Tạm khóa" : "Hoạt động"}
              </StatusTag>
              {locked && <p className="text-[length:var(--text-xs)] text-[var(--color-text-muted)]">Đến {formatDateTime(user.lockoutEnd!)}</p>}
            </div>
          );
        }
      },
      {
        key: "actions",
        header: "Thao tác",
        align: "right",
        render: (user) => {
          if (user.isSystemAccount || !lookups) return <span className="text-[length:var(--text-xs)] text-[var(--color-text-muted)]">—</span>;
          return (
            <StaffActions user={user} onChoose={action => { setActionError(""); setEdit({ action, user }); }} />
          );
        }
      }
    ],
    [lookups]
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Nhân viên</h1>
        <div className="flex flex-wrap gap-2">
          <button className={adminButton} onClick={copyLoginLink}><Link2 size={16} /> Liên kết đăng nhập nhân viên</button>
          <button className={adminPrimary} disabled={!lookups} onClick={() => setEdit({ action: "create" })}><Plus size={16} /> Thêm nhân viên</button>
        </div>
      </header>
      {loginLink && <label className="block text-sm">Liên kết đăng nhập nhân viên<input className={adminField} readOnly value={loginLink} onFocus={e => e.target.select()} /></label>}
      {lookupsError && <AdminAlert tone="danger">{lookupsError}</AdminAlert>}

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-teal-800"><Filter size={16} /> Bộ lọc</h2>
        <form ref={filterRef} className="grid gap-3 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_auto] xl:items-end" onSubmit={search}>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]"><span>Tên hoặc email</span><input type="search" name="search" autoComplete="off" maxLength={200} className={adminField} /></label>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Chi nhánh</span>
            <select name="clinicId" className={adminField}>
              <option value="">Tất cả chi nhánh</option>
              {lookups?.clinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Vai trò</span>
            <select name="roleId" className={adminField}>
              <option value="">Tất cả vai trò</option>
              {lookups?.roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Trạng thái</span>
            <select name="isActive" className={adminField}>
              <option value="">Tất cả</option>
              <option value="true">Hoạt động</option>
              <option value="false">Vô hiệu hóa</option>
            </select>
          </label>
          <button type="submit" className={adminButton}>Lọc</button>
        </form>
      </section>

      <div className="space-y-3">
        <DataTable<StaffAccount>
          columns={columns}
          data={result?.items ?? []}
          keyExtractor={(user) => user.id}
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
          emptyDescription="Tạo tài khoản đầu tiên hoặc xóa bộ lọc hiện tại."
          isFiltered={Boolean(params.get("search") || params.get("clinicId") || params.get("roleId") || params.get("isActive"))}
          onClearFilter={clearFilters}
          minWidth="56rem"
          density={preferences.density}
          emptyAction={lookups ? <button type="button" className={adminPrimary} onClick={() => setEdit({ action: "create" })}>Tạo tài khoản</button> : undefined}
        />
      </div>

      {edit?.action === "profile" && (
        <Drawer isOpen title="Chỉnh sửa nhân viên" description={edit.user.email} placement="right" width="wide"
          onClose={() => { if (!actionBusy) setEdit(undefined); }}>
          <form className="space-y-4" onSubmit={async event => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            const { reason, password } = readAdminConfirmation(event.currentTarget, values);
            setActionBusy(true);
            setActionError("");
            try {
              await staffAdminService.editProfile(edit.user.id, {
                fullName: String(values.get("fullName") ?? ""), phone: String(values.get("phone") ?? ""),
                address: String(values.get("address") ?? ""), reason
              }, password);
              saved("Đã lưu thông tin nhân viên.");
            } catch (cause) {
              setActionError(cause instanceof Error ? cause.message : "Không lưu được thông tin nhân viên.");
            } finally { setActionBusy(false); }
          }}>
            <fieldset disabled={actionBusy} className="grid gap-4">
              <label>Họ và tên<input className={adminField} name="fullName" required maxLength={120} defaultValue={edit.user.fullName} /></label>
              <label>Số điện thoại<input className={adminField} type="tel" name="phone" maxLength={30} defaultValue={edit.user.phone ?? ""} /></label>
              <label>Địa chỉ<input className={adminField} name="address" maxLength={250} defaultValue={edit.user.address ?? ""} /></label>
              <AdminConfirmationFields />
              {actionError && <p role="alert" className="text-red-700">{actionError}</p>}
              <button type="submit" className={adminPrimary}>{actionBusy ? "Đang lưu…" : "Lưu thay đổi"}</button>
            </fieldset>
          </form>
        </Drawer>
      )}
      {edit && lookups && (edit.action === "assign" || edit.action === "create") && (
        <Drawer
          isOpen
          onClose={() => setEdit(undefined)}
          title={edit.action === "create" ? "Tạo tài khoản nhân sự" : "Phân quyền theo chi nhánh"}
          description={edit.action === "create" ? "Thông tin đăng nhập và phạm vi làm việc của nhân sự." : `${edit.user.fullName} · ${edit.user.email}`}
          placement="right"
          width="wide"
        >
          <StaffAssignmentForm
            embedded
            user={edit.action === "assign" ? edit.user : undefined}
            roles={lookups.roles.filter((role) => role.name.toLowerCase() !== "superadmin")}
            clinics={lookups.clinics}
            onClose={() => setEdit(undefined)}
            onSaved={saved}
          />
        </Drawer>
      )}

      {edit && (edit.action === "status" || edit.action === "unlock") && (
        <AdminActionDialog
          isOpen
          title={edit.action === "unlock" ? "Mở khóa đăng nhập" : edit.user.isActive ? "Vô hiệu hóa tài khoản" : "Kích hoạt tài khoản"}
          description={`${edit.user.fullName} · ${edit.user.email}`}
          confirmLabel={edit.action === "unlock" ? "Mở khóa" : edit.user.isActive ? "Vô hiệu hóa" : "Kích hoạt"}
          destructive={edit.action !== "unlock" && edit.user.isActive}
          busy={actionBusy}
          error={actionError}
          onClose={() => setEdit(undefined)}
          onConfirm={async (input) => {
            setActionBusy(true);
            setActionError("");
            try {
              if (edit.action === "unlock") await staffAdminService.unlock(edit.user.id, input.reason, input.password);
              else await staffAdminService.setStatus(edit.user.id, !edit.user.isActive, input.reason, input.password);
              saved("Đã cập nhật trạng thái tài khoản.");
            } catch (cause) {
              setActionError(cause instanceof Error ? cause.message : "Không cập nhật được tài khoản.");
            } finally {
              setActionBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}

function StaffActions({ user, onChoose }: { user: StaffAccount; onChoose: (action: "assign" | "profile" | "status" | "unlock") => void }) {
  const menu = useRef<HTMLDivElement>(null);
  const id = "staff-actions-" + user.id;
  const item = "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-slate-100";
  return <>
    <button type="button" popoverTarget={id} aria-label={`Thao tác với ${user.fullName}`} title="Thao tác"
      className="inline-grid size-9 place-items-center rounded-lg bg-teal-800 text-white hover:bg-teal-900"
      onClick={event => {
        const rect = event.currentTarget.getBoundingClientRect();
        if (!menu.current) return;
        const above = window.innerHeight - rect.bottom < 190;
        Object.assign(menu.current.style, { left: Math.max(8, rect.right - 184) + "px",
          top: above ? "auto" : rect.bottom + 4 + "px", bottom: above ? window.innerHeight - rect.top + 4 + "px" : "auto" });
      }}><List size={18} /></button>
    <div id={id} popover="auto" ref={menu} className="fixed inset-auto m-0 w-[184px] rounded-xl border border-slate-200 bg-white p-1 shadow-lg"
      onClick={() => menu.current?.hidePopover()}>
      <button className={item} onClick={() => onChoose("assign")}><LockKeyhole size={16} /> Phân quyền</button>
      <button className={item} onClick={() => onChoose("profile")}><Pencil size={16} /> Chỉnh sửa</button>
      <button className={item} onClick={() => onChoose("status")}>{user.isActive ? <Ban size={16} className="text-red-700" /> : <Power size={16} />}
        {user.isActive ? "Cấm truy cập" : "Kích hoạt lại"}</button>
      {user.lockoutEnd && new Date(user.lockoutEnd) > new Date() && <button className={item} onClick={() => onChoose("unlock")}><KeyRound size={16} /> Mở khóa</button>}
    </div>
  </>;
}

function Assignments({ user, lookups }: { user: StaffAccount; lookups?: { roles: StaffRole[]; clinics: StaffClinic[] } }) {
  if (!lookups || user.assignments.length === 0) {
    return <span className="text-[length:var(--text-xs)] text-[var(--color-text-muted)]">Chưa phân công</span>;
  }
  const visible = user.assignments.slice(0, 2);
  return (
    <div className="flex max-w-72 flex-wrap gap-1.5">
      {visible.map((item) => {
        const role = lookups.roles.find((entry) => entry.id === item.roleId)?.name ?? item.roleId;
        const clinic = item.clinicId
          ? lookups.clinics.find((entry) => entry.id === item.clinicId)?.name ?? item.clinicId
          : "Toàn hệ thống";
        return (
          <span key={`${item.roleId}-${item.clinicId}`} className="max-w-72 whitespace-normal break-words rounded-[var(--radius)] bg-[var(--color-surface-muted)] px-2 py-0.5 text-[length:var(--text-xs)] text-[var(--color-text)]">
            {role} · {clinic}
            {item.clinicId && item.clinicId === user.defaultClinicId ? " (mặc định)" : ""}
          </span>
        );
      })}
      {user.assignments.length > visible.length && <span className="text-[length:var(--text-xs)] text-[var(--color-text-muted)]">+{user.assignments.length - visible.length}</span>}
    </div>
  );
}
