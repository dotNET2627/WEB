"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Plus } from "lucide-react";
import { clinicDate, formatDateTime, formatVND } from "@/lib/format";
import { readAdminPreferences, useAdminPreferences } from "@/lib/admin-preferences";
import { payrollService, type PayrollBonusRow, type PayrollStaffRow } from "@/services/payroll-service";
import { staffAdminService, type StaffClinic, type StaffRole } from "@/services/staff-admin-service";
import type { PagedResponse } from "@/types/api";
import { AdminActionDialog, AdminAlert, AdminPageHeader, AdminPanel } from "@/components/admin/admin-ui";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { StatusTag } from "@/components/ui/status-tag";
import { useToast } from "@/components/ui/toast";
import { adminButton, adminField, adminPrimary } from "@/features/staff-admin/controls";

type Tab = "salary" | "bonus";

export function PayrollView() {
  const { showToast } = useToast();
  const preferences = useAdminPreferences();
  const [tab, setTab] = useState<Tab>("salary");
  const salaryFilterRef = useRef<HTMLFormElement>(null);
  const bonusFilterRef = useRef<HTMLFormElement>(null);
  const [lookups, setLookups] = useState<{ roles: StaffRole[]; clinics: StaffClinic[] }>();
  const [lookupsError, setLookupsError] = useState("");

  const [salaryResult, setSalaryResult] = useState<PagedResponse<PayrollStaffRow>>();
  const [salaryParams, setSalaryParams] = useState(() => new URLSearchParams({ pageSize: String(readAdminPreferences().pageSize) }));
  const [salaryRevision, setSalaryRevision] = useState(0);
  const [salaryError, setSalaryError] = useState("");

  const [bonusResult, setBonusResult] = useState<PagedResponse<PayrollBonusRow>>();
  const [bonusParams, setBonusParams] = useState(() => new URLSearchParams({ pageSize: String(readAdminPreferences().pageSize) }));
  const [bonusRevision, setBonusRevision] = useState(0);
  const [bonusError, setBonusError] = useState("");

  const [salaryEdit, setSalaryEdit] = useState<PayrollStaffRow>();
  const [bonusEdit, setBonusEdit] = useState<PayrollBonusRow | "new">();
  const [deleteTarget, setDeleteTarget] = useState<PayrollBonusRow>();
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
    payrollService.listSalaries(salaryParams, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setSalaryResult(data);
          setSalaryError("");
        }
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setSalaryError(cause.message);
      });
    return () => controller.abort();
  }, [salaryParams, salaryRevision]);

  useEffect(() => {
    const controller = new AbortController();
    payrollService.listBonuses(bonusParams, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setBonusResult(data);
          setBonusError("");
        }
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setBonusError(cause.message);
      });
    return () => controller.abort();
  }, [bonusParams, bonusRevision]);

  const reloadSalaries = useCallback((query?: URLSearchParams) => {
    setSalaryResult(undefined);
    setSalaryError("");
    if (query) setSalaryParams(query);
    else setSalaryRevision((value) => value + 1);
  }, []);

  const reloadBonuses = useCallback((query?: URLSearchParams) => {
    setBonusResult(undefined);
    setBonusError("");
    if (query) setBonusParams(query);
    else setBonusRevision((value) => value + 1);
  }, []);

  function searchSalaries(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get("search") ?? "").trim();
    const next = new URLSearchParams();
    if (term) next.set("search", term);
    next.set("page", "1");
    next.set("pageSize", salaryParams.get("pageSize") ?? String(preferences.pageSize));
    reloadSalaries(next);
  }

  function clearSalaryFilters() {
    salaryFilterRef.current?.reset();
    reloadSalaries(new URLSearchParams({ page: "1", pageSize: salaryParams.get("pageSize") ?? String(preferences.pageSize) }));
  }

  function searchBonuses(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get("search") ?? "").trim();
    const next = new URLSearchParams();
    if (term) next.set("search", term);
    next.set("page", "1");
    next.set("pageSize", bonusParams.get("pageSize") ?? String(preferences.pageSize));
    reloadBonuses(next);
  }

  function clearBonusFilters() {
    bonusFilterRef.current?.reset();
    reloadBonuses(new URLSearchParams({ page: "1", pageSize: bonusParams.get("pageSize") ?? String(preferences.pageSize) }));
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next: Tab = tab === "salary" ? "bonus" : "salary";
    setTab(next);
    document.getElementById(`payroll-tab-${next}`)?.focus();
  }

  const salaryColumns: Column<PayrollStaffRow>[] = useMemo(
    () => [
      {
        key: "staff",
        header: "Nhân sự",
        render: (row) => (
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-[var(--color-text)]">{row.fullName}</p>
              {row.isSystemAccount && <StatusTag variant="neutral">Hệ thống</StatusTag>}
            </div>
            <p className="break-all text-[length:var(--text-sm)] text-[var(--color-text-muted)]">{row.email}</p>
          </div>
        )
      },
      {
        key: "assignments",
        header: "Phân công",
        render: (row) => <Assignments assignments={row.assignments} lookups={lookups} />
      },
      {
        key: "baseSalary",
        header: "Lương cơ bản",
        align: "right",
        render: (row) => (
          <span className={row.baseSalary == null ? "text-[length:var(--text-sm)] text-[var(--color-text-muted)]" : "whitespace-nowrap text-[length:var(--text-sm)] font-medium text-[var(--color-text)]"}>
            {row.baseSalary == null ? "Chưa thiết lập" : formatVND(row.baseSalary)}
          </span>
        )
      },
      {
        key: "totalBonus",
        header: "Tổng thưởng",
        align: "right",
        render: (row) => <span className="whitespace-nowrap text-[length:var(--text-sm)] text-[var(--color-text)]">{formatVND(row.totalBonus)}</span>
      },
      {
        key: "actions",
        header: "Thao tác",
        align: "right",
        render: (row) => (
          <button
            type="button"
            className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]"
            onClick={() => setSalaryEdit(row)}
          >
            Sửa lương
          </button>
        )
      }
    ],
    [lookups]
  );

  const bonusColumns: Column<PayrollBonusRow>[] = useMemo(
    () => [
      {
        key: "staff",
        header: "Nhân sự",
        render: (row) => (
          <div className="min-w-0 space-y-1">
            <p className="font-semibold text-[var(--color-text)]">{row.fullName || "—"}</p>
            <p className="break-all text-[length:var(--text-sm)] text-[var(--color-text-muted)]">{row.email}</p>
          </div>
        )
      },
      {
        key: "amount",
        header: "Số tiền",
        align: "right",
        render: (row) => <span className="whitespace-nowrap text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">{formatVND(row.amount)}</span>
      },
      {
        key: "reason",
        header: "Lý do",
        render: (row) => <p className="min-w-48 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-[var(--color-text)]">{row.reason}</p>
      },
      {
        key: "awardedAt",
        header: "Ngày thưởng",
        render: (row) => <span className="whitespace-nowrap text-[length:var(--text-xs)] tabular-nums text-[var(--color-text-muted)]">{formatDateTime(row.awardedAt)}</span>
      },
      {
        key: "actions",
        header: "Thao tác",
        align: "right",
        render: (row) => (
          <div className="flex flex-wrap justify-end gap-1.5">
            <button
              type="button"
              className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]"
              onClick={() => setBonusEdit(row)}
            >
              Sửa
            </button>
            <button
              type="button"
              className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]"
              onClick={() => { setActionError(""); setDeleteTarget(row); }}
            >
              Xóa
            </button>
          </div>
        )
      }
    ],
    []
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Quản trị lương"
        title="Lương & Thưởng"
        description="Thiết lập lương cơ bản và ghi nhận các khoản thưởng cho nhân sự."
      />

      {lookupsError && <AdminAlert tone="danger">{lookupsError}</AdminAlert>}

      <div role="tablist" aria-label="Lương và thưởng" className="flex gap-1 border-b border-[var(--color-border)]">
        <button
          type="button"
          role="tab"
          id="payroll-tab-salary"
          aria-selected={tab === "salary"}
          aria-controls="payroll-panel-salary"
          tabIndex={tab === "salary" ? 0 : -1}
          onClick={() => setTab("salary")}
          onKeyDown={onTabKeyDown}
          className={`-mb-px border-b-2 px-4 py-2.5 text-[length:var(--text-sm)] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] ${
            tab === "salary"
              ? "border-[var(--color-primary)] text-[var(--color-primary)]"
              : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          Lương
        </button>
        <button
          type="button"
          role="tab"
          id="payroll-tab-bonus"
          aria-selected={tab === "bonus"}
          aria-controls="payroll-panel-bonus"
          tabIndex={tab === "bonus" ? 0 : -1}
          onClick={() => setTab("bonus")}
          onKeyDown={onTabKeyDown}
          className={`-mb-px border-b-2 px-4 py-2.5 text-[length:var(--text-sm)] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] ${
            tab === "bonus"
              ? "border-[var(--color-primary)] text-[var(--color-primary)]"
              : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          Thưởng
        </button>
      </div>

      <section
        role="tabpanel"
        id="payroll-panel-salary"
        aria-labelledby="payroll-tab-salary"
        hidden={tab !== "salary"}
        className="space-y-4"
      >
        <AdminPanel padding="compact">
          <form ref={salaryFilterRef} className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={searchSalaries}>
            <label className="min-w-0 flex-1 space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
              <span>Tìm nhân sự</span>
              <input type="search" name="search" autoComplete="off" maxLength={200} className={adminField} placeholder="Tên hoặc email…" />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={adminButton}>Tìm</button>
              <button type="button" className={adminButton} onClick={clearSalaryFilters}>Xóa lọc</button>
            </div>
          </form>
        </AdminPanel>

        <DataTable<PayrollStaffRow>
          columns={salaryColumns}
          data={salaryResult?.items ?? []}
          keyExtractor={(row) => row.userId}
          isLoading={!salaryResult && !salaryError}
          error={salaryError}
          onRetry={() => reloadSalaries()}
          page={salaryResult?.page ?? 1}
          pageSize={salaryResult?.pageSize ?? 20}
          totalCount={salaryResult?.totalCount ?? 0}
          onPageChange={(page) => {
            const query = new URLSearchParams(salaryParams);
            query.set("page", String(page));
            reloadSalaries(query);
          }}
          emptyTitle="Chưa có tài khoản nhân sự"
          emptyDescription="Danh sách lương hiển thị theo tài khoản nhân sự hiện có."
          isFiltered={Boolean(salaryParams.get("search"))}
          onClearFilter={clearSalaryFilters}
          minWidth="60rem"
          density={preferences.density}
        />
      </section>

      <section
        role="tabpanel"
        id="payroll-panel-bonus"
        aria-labelledby="payroll-tab-bonus"
        hidden={tab !== "bonus"}
        className="space-y-4"
      >
        <AdminPanel padding="compact">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <form ref={bonusFilterRef} className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-end" onSubmit={searchBonuses}>
              <label className="min-w-0 flex-1 space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
                <span>Tìm khoản thưởng</span>
                <input type="search" name="search" autoComplete="off" maxLength={200} className={adminField} placeholder="Tên, email hoặc lý do…" />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={adminButton}>Tìm</button>
                <button type="button" className={adminButton} onClick={clearBonusFilters}>Xóa lọc</button>
              </div>
            </form>
            <button type="button" className={adminPrimary} onClick={() => setBonusEdit("new")}>
              <Plus size={16} aria-hidden="true" /> Thêm thưởng
            </button>
          </div>
        </AdminPanel>

        <DataTable<PayrollBonusRow>
          columns={bonusColumns}
          data={bonusResult?.items ?? []}
          keyExtractor={(row) => row.id}
          isLoading={!bonusResult && !bonusError}
          error={bonusError}
          onRetry={() => reloadBonuses()}
          page={bonusResult?.page ?? 1}
          pageSize={bonusResult?.pageSize ?? 20}
          totalCount={bonusResult?.totalCount ?? 0}
          onPageChange={(page) => {
            const query = new URLSearchParams(bonusParams);
            query.set("page", String(page));
            reloadBonuses(query);
          }}
          emptyTitle="Chưa có khoản thưởng"
          emptyDescription="Thêm khoản thưởng đầu tiên để bắt đầu ghi nhận."
          isFiltered={Boolean(bonusParams.get("search"))}
          onClearFilter={clearBonusFilters}
          minWidth="52rem"
          density={preferences.density}
        />
      </section>

      {salaryEdit && (
        <SalaryDrawer
          key={salaryEdit.userId}
          row={salaryEdit}
          onClose={() => setSalaryEdit(undefined)}
          onSaved={(message) => {
            setSalaryEdit(undefined);
            showToast(message, "success");
            reloadSalaries();
          }}
        />
      )}

      {bonusEdit && (
        <BonusDrawer
          key={bonusEdit === "new" ? "new" : bonusEdit.id}
          bonus={bonusEdit === "new" ? undefined : bonusEdit}
          onClose={() => setBonusEdit(undefined)}
          onSaved={(message) => {
            setBonusEdit(undefined);
            showToast(message, "success");
            reloadSalaries();
            reloadBonuses();
          }}
        />
      )}

      {deleteTarget && (
        <AdminActionDialog
          isOpen
          title="Xóa khoản thưởng"
          description={`${deleteTarget.fullName} · ${deleteTarget.reason} · ${formatVND(deleteTarget.amount)}`}
          confirmLabel="Xóa khoản thưởng"
          destructive
          busy={actionBusy}
          error={actionError}
          onClose={() => {
            setDeleteTarget(undefined);
            setActionError("");
          }}
          onConfirm={async (input) => {
            setActionBusy(true);
            setActionError("");
            try {
              await payrollService.deleteBonus(deleteTarget.id, input.reason, input.password);
              setDeleteTarget(undefined);
              showToast("Đã xóa khoản thưởng.", "success");
              reloadSalaries();
              reloadBonuses();
            } catch (cause) {
              setActionError(cause instanceof Error ? cause.message : "Không xóa được khoản thưởng.");
            } finally {
              setActionBusy(false);
            }
          }}
        />
      )}
    </div>
  );
}

function Assignments({ assignments, lookups }: {
  assignments: PayrollStaffRow["assignments"];
  lookups?: { roles: StaffRole[]; clinics: StaffClinic[] };
}) {
  if (!lookups || assignments.length === 0) {
    return <span className="text-[length:var(--text-xs)] text-[var(--color-text-muted)]">Chưa phân công</span>;
  }
  const visible = assignments.slice(0, 2);
  return (
    <div className="flex max-w-72 flex-wrap gap-1.5">
      {visible.map((item, index) => {
        const role = lookups.roles.find((entry) => entry.id === item.roleId)?.name ?? item.roleId;
        const clinic = item.clinicId
          ? lookups.clinics.find((entry) => entry.id === item.clinicId)?.name ?? item.clinicId
          : "Toàn hệ thống";
        return (
          <span
            key={`${item.roleId}-${item.clinicId ?? "all"}-${index}`}
            className="max-w-72 whitespace-normal break-words rounded-[var(--radius)] bg-[var(--color-surface-muted)] px-2 py-0.5 text-[length:var(--text-xs)] text-[var(--color-text)]"
          >
            {role} · {clinic}
          </span>
        );
      })}
      {assignments.length > visible.length && (
        <span className="text-[length:var(--text-xs)] text-[var(--color-text-muted)]">+{assignments.length - visible.length}</span>
      )}
    </div>
  );
}

function SalaryDrawer({ row, onClose, onSaved }: {
  row: PayrollStaffRow;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [baseSalary, setBaseSalary] = useState(row.baseSalary != null ? String(row.baseSalary) : "");
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const numericSalary = Number(baseSalary);
  const preview = baseSalary.trim() !== "" && Number.isFinite(numericSalary) && numericSalary >= 0
    ? formatVND(numericSalary)
    : "Chưa nhập";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (baseSalary.trim() === "" || !Number.isFinite(numericSalary) || numericSalary < 0) {
      setError("Vui lòng nhập lương cơ bản hợp lệ (từ 0 trở lên).");
      return;
    }
    if (!reason.trim()) {
      setError("Vui lòng nhập lý do thay đổi.");
      return;
    }
    if (!password.trim()) {
      setError("Vui lòng nhập mật khẩu quản trị.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await payrollService.setSalary(row.userId, numericSalary, reason.trim(), password);
      onSaved("Đã cập nhật lương cơ bản.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không cập nhật được lương cơ bản.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      isOpen
      onClose={onClose}
      title="Sửa lương"
      description={`${row.fullName} · ${row.email}`}
      placement="right"
    >
      <form className="space-y-4" onSubmit={(event) => void submit(event)} aria-busy={saving}>
        <fieldset disabled={saving} className="space-y-4">
          <div className="space-y-1">
            <label className="block space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
              <span>Lương cơ bản (VNĐ) <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
              <input
                className={adminField}
                type="number"
                name="baseSalary"
                inputMode="numeric"
                autoComplete="off"
                min={0}
                max={1_000_000_000_000}
                step={1000}
                required
                value={baseSalary}
                onChange={(event) => { setBaseSalary(event.target.value); if (error) setError(""); }}
              />
            </label>
            <p aria-live="polite" className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
              Xem trước: <span className="font-semibold tabular-nums text-[var(--color-text)]">{preview}</span>
            </p>
          </div>
          <label className="block space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Lý do thay đổi <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
            <textarea
              className="ui-field min-h-20 resize-y"
              name="reason"
              autoComplete="off"
              maxLength={500}
              required
              value={reason}
              onChange={(event) => { setReason(event.target.value); if (error) setError(""); }}
            />
          </label>
          <label className="block space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Mật khẩu quản trị <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
            <input
              className={adminField}
              type="password"
              name="adminPassword"
              autoComplete="current-password"
              maxLength={512}
              required
              value={password}
              onChange={(event) => { setPassword(event.target.value); if (error) setError(""); }}
            />
          </label>
          {error && <AdminAlert tone="danger">{error}</AdminAlert>}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button type="button" className="ui-button" onClick={onClose} disabled={saving}>Hủy bỏ</button>
            <button type="submit" className={adminPrimary} disabled={saving}>{saving ? "Đang lưu…" : "Lưu lương"}</button>
          </div>
        </fieldset>
      </form>
    </Drawer>
  );
}

function BonusDrawer({ bonus, onClose, onSaved }: {
  bonus?: PayrollBonusRow;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [userId, setUserId] = useState(bonus?.userId ?? "");
  const [amount, setAmount] = useState(bonus ? String(bonus.amount) : "");
  const [reason, setReason] = useState(bonus?.reason ?? "");
  const [awardedDate, setAwardedDate] = useState(() => (bonus ? clinicDate(new Date(bonus.awardedAt)) : clinicDate()));
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const fixedOption = bonus ? { value: bonus.userId, label: `${bonus.fullName} · ${bonus.email}` } : undefined;

  async function searchStaff(search: string) {
    const data = await staffAdminService.listStaff(
      new URLSearchParams({ search, pageSize: "20" }),
      new AbortController().signal
    );
    const options = data.items.map((user) => ({ value: user.id, label: `${user.fullName} · ${user.email}` }));
    return fixedOption && !options.some((option) => option.value === fixedOption.value)
      ? [fixedOption, ...options]
      : options;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const numericAmount = Number(amount);
    if (!userId) {
      setError("Vui lòng chọn nhân sự.");
      return;
    }
    if (amount.trim() === "" || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Số tiền thưởng phải lớn hơn 0.");
      return;
    }
    if (!reason.trim()) {
      setError("Vui lòng nhập lý do thưởng.");
      return;
    }
    const date = new Date(`${awardedDate}T00:00:00`);
    if (!awardedDate || Number.isNaN(date.getTime())) {
      setError("Vui lòng chọn ngày thưởng hợp lệ.");
      return;
    }
    if (!password.trim()) {
      setError("Vui lòng nhập mật khẩu quản trị.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload = { amount: numericAmount, reason: reason.trim(), awardedAt: date.toISOString() };
      if (bonus) await payrollService.updateBonus(bonus.id, payload, password);
      else await payrollService.createBonus({ ...payload, userId }, password);
      onSaved(bonus ? "Đã cập nhật khoản thưởng." : "Đã thêm khoản thưởng.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được khoản thưởng.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      isOpen
      onClose={onClose}
      title={bonus ? "Sửa khoản thưởng" : "Thêm khoản thưởng"}
      description={bonus ? `${bonus.fullName} · ${bonus.email}` : "Chọn nhân sự, số tiền và lý do thưởng."}
      placement="right"
    >
      <form className="space-y-4" onSubmit={(event) => void submit(event)} aria-busy={saving}>
        <fieldset disabled={saving} className="space-y-4">
          <label className="block space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span className="block">Nhân sự <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
            <SearchableSelect
              value={userId}
              onChange={(value) => { if (bonus) return; setUserId(value); if (error) setError(""); }}
              placeholder="Tìm theo tên hoặc email…"
              disabled={Boolean(bonus) || saving}
              searchFn={searchStaff}
              initialOptions={fixedOption ? [fixedOption] : []}
              getOptionLabel={(option) => option.label}
              getOptionKey={(option) => option.value}
            />
          </label>
          <label className="block space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Số tiền (VNĐ) <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
            <input
              className={adminField}
              type="number"
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              min={1}
              max={1_000_000_000_000}
              required
              value={amount}
              onChange={(event) => { setAmount(event.target.value); if (error) setError(""); }}
            />
          </label>
          <label className="block space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Lý do thưởng <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
            <textarea
              className="ui-field min-h-20 resize-y"
              name="reason"
              autoComplete="off"
              maxLength={500}
              required
              value={reason}
              onChange={(event) => { setReason(event.target.value); if (error) setError(""); }}
            />
          </label>
          <label className="block space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Ngày thưởng <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
            <input
              className={adminField}
              type="date"
              name="awardedAt"
              autoComplete="off"
              required
              value={awardedDate}
              onChange={(event) => { setAwardedDate(event.target.value); if (error) setError(""); }}
            />
          </label>
          <label className="block space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Mật khẩu quản trị <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
            <input
              className={adminField}
              type="password"
              name="adminPassword"
              autoComplete="current-password"
              maxLength={512}
              required
              value={password}
              onChange={(event) => { setPassword(event.target.value); if (error) setError(""); }}
            />
          </label>
          {error && <AdminAlert tone="danger">{error}</AdminAlert>}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button type="button" className="ui-button" onClick={onClose} disabled={saving}>Hủy bỏ</button>
            <button type="submit" className={adminPrimary} disabled={saving}>
              {saving ? "Đang lưu…" : bonus ? "Lưu thay đổi" : "Thêm khoản thưởng"}
            </button>
          </div>
        </fieldset>
      </form>
    </Drawer>
  );
}
