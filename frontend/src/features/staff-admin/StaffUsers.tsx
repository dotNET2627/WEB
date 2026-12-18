"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { formatDateTime } from "@/lib/format";
import { readAdminPreferences, useAdminPreferences } from "@/lib/admin-preferences";
import { staffAdminService, type StaffAccount, type StaffClinic, type StaffRole } from "@/services/staff-admin-service";
import type { PagedResponse } from "@/types/api";
import { AdminActionDialog, AdminAlert, AdminPageHeader, AdminPanel } from "@/components/admin/admin-ui";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { StatusTag } from "@/components/ui/status-tag";
import { useToast } from "@/components/ui/toast";
import { adminButton, adminField, adminPrimary } from "./controls";
import { StaffAssignmentForm } from "./StaffAssignmentForm";

type Edit =
  | { action: "assign" | "status" | "unlock"; user: StaffAccount }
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

  const columns: Column<StaffAccount>[] = useMemo(
    () => [
      {
        key: "staff",
        header: "Nhân sự",
        render: (user) => (
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-[var(--color-text)]">{user.fullName}</p>
              {user.isSystemAccount && <StatusTag variant="neutral">Hệ thống</StatusTag>}
            </div>
            <p className="break-all text-[length:var(--text-sm)] text-[var(--color-text-muted)]">{user.email}</p>
          </div>
        )
      },
      {
        key: "assignments",
        header: "Phân công",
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
            <div className="flex flex-wrap justify-end gap-1.5">
              <button type="button" className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]" onClick={() => { setActionError(""); setEdit({ action: "assign", user }); }}>
                Phân quyền
              </button>
              <button type="button" className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]" onClick={() => { setActionError(""); setEdit({ action: "status", user }); }}>
                {user.isActive ? "Vô hiệu hóa" : "Kích hoạt"}
              </button>
              {user.lockoutEnd && new Date(user.lockoutEnd) > new Date() && (
                <button type="button" className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]" onClick={() => { setActionError(""); setEdit({ action: "unlock", user }); }}>
                  Mở khóa
                </button>
              )}
            </div>
          );
        }
      }
    ],
    [lookups]
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Quản trị nhân sự"
        title="Tài khoản nhân sự"
        description="Cấp tài khoản, phân quyền theo chi nhánh và kiểm soát trạng thái đăng nhập."
        actions={lookups && !edit ? (
          <button type="button" className="ui-button-primary" onClick={() => { setActionError(""); setEdit({ action: "create" }); }}>
            <Plus size={16} aria-hidden="true" /> Tạo tài khoản
          </button>
        ) : undefined}
      />

      {lookupsError && <AdminAlert tone="danger">{lookupsError}</AdminAlert>}

      <AdminPanel padding="compact">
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
      </AdminPanel>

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
