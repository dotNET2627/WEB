"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Plus } from "lucide-react";
import { ApiClientError } from "@/lib/api-client";
import { clinicDate, formatDate, formatDateTime, formatVND } from "@/lib/format";
import { readAdminPreferences, useAdminPreferences } from "@/lib/admin-preferences";
import {
  payrollService,
  type BonusCategory,
  type BonusStatus,
  type PayrollBonusRow,
  type PayrollPeriod,
  type PayrollPeriodItem,
  type PayrollPeriodStatus,
  type PayrollStaffRow,
  type StaffSalaryHistoryEntry
} from "@/services/payroll-service";
import { staffAdminService, type StaffClinic, type StaffRole } from "@/services/staff-admin-service";
import type { PagedResponse } from "@/types/api";
import { AdminActionDialog, AdminAlert, AdminPageHeader, AdminPanel } from "@/components/admin/admin-ui";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { StatusTag, type StatusVariant } from "@/components/ui/status-tag";
import { useToast } from "@/components/ui/toast";
import { adminButton, adminField, adminPrimary } from "@/features/staff-admin/controls";

type Tab = "salary" | "bonus" | "period";

const TAB_LIST: { id: Tab; label: string }[] = [
  { id: "salary", label: "Lương" },
  { id: "bonus", label: "Thưởng" },
  { id: "period", label: "Bảng lương" }
];

const BONUS_CATEGORIES: { value: BonusCategory; label: string }[] = [
  { value: "overtime", label: "Tăng ca" },
  { value: "performance", label: "Thành tích" },
  { value: "holiday", label: "Lễ" },
  { value: "other", label: "Khác" }
];

const BONUS_STATUS_META: Record<BonusStatus, { label: string; variant: StatusVariant }> = {
  pending: { label: "Chờ duyệt", variant: "warning" },
  approved: { label: "Đã duyệt", variant: "info" },
  paid: { label: "Đã chi", variant: "success" },
  void: { label: "Đã hủy", variant: "neutral" }
};

const PERIOD_STATUS_META: Record<PayrollPeriodStatus, { label: string; variant: StatusVariant }> = {
  draft: { label: "Nháp", variant: "neutral" },
  locked: { label: "Đã khóa", variant: "warning" },
  paid: { label: "Đã chi", variant: "success" }
};

type BonusActionKind = "approve" | "pay" | "void";
type PeriodActionKind = "generate" | "lock" | "pay";

function currentPeriod(): string {
  return clinicDate().slice(0, 7);
}

function formatDay(value: string | null | undefined): string {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : formatDate(value);
}

function categoryLabel(value: string): string {
  return BONUS_CATEGORIES.find((entry) => entry.value === value)?.label ?? value;
}

function bonusStatusMeta(value: BonusStatus) {
  return BONUS_STATUS_META[value] ?? { label: value, variant: "neutral" as const };
}

export function PayrollView() {
  const { showToast } = useToast();
  const preferences = useAdminPreferences();
  const [tab, setTab] = useState<Tab>("salary");
  const salaryFilterRef = useRef<HTMLFormElement>(null);
  const bonusFilterRef = useRef<HTMLFormElement>(null);
  const [lookups, setLookups] = useState<{ roles: StaffRole[]; clinics: StaffClinic[] }>();
  const [lookupsError, setLookupsError] = useState("");

  const [salaryResult, setSalaryResult] = useState<PagedResponse<PayrollStaffRow>>();
  const [salaryParams, setSalaryParams] = useState(
    () =>
      new URLSearchParams({
        pageSize: String(readAdminPreferences().pageSize),
        period: currentPeriod()
      })
  );
  const [salaryRevision, setSalaryRevision] = useState(0);
  const [salaryError, setSalaryError] = useState("");

  const [bonusResult, setBonusResult] = useState<PagedResponse<PayrollBonusRow>>();
  const [bonusParams, setBonusParams] = useState(() => new URLSearchParams({ pageSize: String(readAdminPreferences().pageSize) }));
  const [bonusRevision, setBonusRevision] = useState(0);
  const [bonusError, setBonusError] = useState("");

  const [salaryEdit, setSalaryEdit] = useState<PayrollStaffRow>();
  const [salaryHistoryTarget, setSalaryHistoryTarget] = useState<PayrollStaffRow>();
  const [bonusEdit, setBonusEdit] = useState<PayrollBonusRow | "new">();
  const [bonusAction, setBonusAction] = useState<{ kind: BonusActionKind; row: PayrollBonusRow }>();
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const [periodInput, setPeriodInput] = useState(() => currentPeriod());
  const [viewedPeriod, setViewedPeriod] = useState(() => currentPeriod());
  const [periodData, setPeriodData] = useState<PayrollPeriod | null>(null);
  const [periodMissing, setPeriodMissing] = useState(false);
  const [periodLoading, setPeriodLoading] = useState(true);
  const [periodError, setPeriodError] = useState("");
  const [periodRevision, setPeriodRevision] = useState(0);
  const [periodAction, setPeriodAction] = useState<PeriodActionKind>();
  const [periodActionBusy, setPeriodActionBusy] = useState(false);
  const [periodActionError, setPeriodActionError] = useState("");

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

  useEffect(() => {
    const controller = new AbortController();
    setPeriodLoading(true);
    setPeriodError("");
    setPeriodMissing(false);
    setPeriodData(null);
    payrollService.getPeriod(viewedPeriod, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setPeriodData(data);
        setPeriodLoading(false);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setPeriodLoading(false);
        if (cause instanceof ApiClientError && cause.status === 404) {
          setPeriodMissing(true);
          return;
        }
        setPeriodError(cause instanceof Error ? cause.message : "Không tải được bảng lương.");
      });
    return () => controller.abort();
  }, [viewedPeriod, periodRevision]);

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

  const reloadPeriod = useCallback(() => setPeriodRevision((value) => value + 1), []);

  function searchSalaries(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const term = String(form.get("search") ?? "").trim();
    const month = String(form.get("period") ?? "").trim();
    const next = new URLSearchParams();
    if (term) next.set("search", term);
    if (month) next.set("period", month);
    next.set("page", "1");
    next.set("pageSize", salaryParams.get("pageSize") ?? String(preferences.pageSize));
    reloadSalaries(next);
  }

  function clearSalaryFilters() {
    salaryFilterRef.current?.reset();
    reloadSalaries(
      new URLSearchParams({
        page: "1",
        pageSize: salaryParams.get("pageSize") ?? String(preferences.pageSize),
        period: currentPeriod()
      })
    );
  }

  function searchBonuses(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const key of ["search", "period", "status", "category"]) {
      const value = String(form.get(key) ?? "").trim();
      if (value) next.set(key, value);
    }
    next.set("page", "1");
    next.set("pageSize", bonusParams.get("pageSize") ?? String(preferences.pageSize));
    reloadBonuses(next);
  }

  function clearBonusFilters() {
    bonusFilterRef.current?.reset();
    reloadBonuses(new URLSearchParams({ page: "1", pageSize: bonusParams.get("pageSize") ?? String(preferences.pageSize) }));
  }

  function viewPeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = periodInput.trim();
    if (!/^\d{4}-\d{2}$/.test(next)) {
      setPeriodError("Vui lòng chọn tháng hợp lệ (YYYY-MM).");
      return;
    }
    if (next === viewedPeriod) reloadPeriod();
    else setViewedPeriod(next);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const index = TAB_LIST.findIndex((entry) => entry.id === tab);
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % TAB_LIST.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + TAB_LIST.length) % TAB_LIST.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = TAB_LIST.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = TAB_LIST[nextIndex].id;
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
        header: "Lương hiện tại",
        align: "right",
        render: (row) => (
          <div className="space-y-0.5">
            <p className={row.baseSalary == null ? "text-[length:var(--text-sm)] text-[var(--color-text-muted)]" : "whitespace-nowrap text-[length:var(--text-sm)] font-medium text-[var(--color-text)]"}>
              {row.baseSalary == null ? "Chưa thiết lập" : formatVND(row.baseSalary)}
            </p>
            {row.baseSalary != null && row.salaryEffectiveFrom && (
              <p className="whitespace-nowrap text-[length:var(--text-xs)] text-[var(--color-text-muted)]">
                Từ {formatDay(row.salaryEffectiveFrom)}
              </p>
            )}
          </div>
        )
      },
      {
        key: "totalBonus",
        header: "Tổng thưởng tháng",
        align: "right",
        render: (row) => <span className="whitespace-nowrap text-[length:var(--text-sm)] text-[var(--color-text)]">{formatVND(row.totalBonus)}</span>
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
              onClick={() => setSalaryEdit(row)}
            >
              Sửa lương
            </button>
            <button
              type="button"
              className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]"
              onClick={() => setSalaryHistoryTarget(row)}
            >
              Lịch sử
            </button>
          </div>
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
        key: "period",
        header: "Kỳ",
        render: (row) => <span className="whitespace-nowrap text-[length:var(--text-sm)] tabular-nums text-[var(--color-text)]">{row.period}</span>
      },
      {
        key: "amount",
        header: "Số tiền",
        align: "right",
        render: (row) => <span className="whitespace-nowrap text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">{formatVND(row.amount)}</span>
      },
      {
        key: "category",
        header: "Loại",
        render: (row) => <span className="whitespace-nowrap text-[length:var(--text-sm)] text-[var(--color-text)]">{categoryLabel(row.category)}</span>
      },
      {
        key: "reason",
        header: "Lý do",
        render: (row) => <p className="min-w-48 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-[var(--color-text)]">{row.reason}</p>
      },
      {
        key: "status",
        header: "Trạng thái",
        render: (row) => {
          const meta = bonusStatusMeta(row.status);
          return (
            <div className="space-y-1">
              <StatusTag variant={meta.variant}>{meta.label}</StatusTag>
              {row.status === "void" && row.voidReason && (
                <p className="max-w-56 whitespace-normal break-words text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{row.voidReason}</p>
              )}
            </div>
          );
        }
      },
      {
        key: "awardedAt",
        header: "Ngày thưởng",
        render: (row) => <span className="whitespace-nowrap text-[length:var(--text-xs)] tabular-nums text-[var(--color-text-muted)]">{formatDay(row.awardedAt)}</span>
      },
      {
        key: "actions",
        header: "Thao tác",
        align: "right",
        render: (row) => (
          <div className="flex flex-wrap justify-end gap-1.5">
            {(row.status === "pending" || row.status === "approved") && (
              <button
                type="button"
                className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]"
                onClick={() => setBonusEdit(row)}
              >
                Sửa
              </button>
            )}
            {row.status === "pending" && (
              <button
                type="button"
                className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]"
                onClick={() => { setActionError(""); setBonusAction({ kind: "approve", row }); }}
              >
                Duyệt
              </button>
            )}
            {row.status === "approved" && (
              <button
                type="button"
                className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]"
                onClick={() => { setActionError(""); setBonusAction({ kind: "pay", row }); }}
              >
                Đã chi
              </button>
            )}
            {row.status !== "void" && (
              <button
                type="button"
                className="ui-button border-[var(--color-danger)] px-2.5 py-1.5 text-[length:var(--text-xs)] text-[var(--color-danger)] hover:bg-[var(--status-danger-bg)]"
                onClick={() => { setActionError(""); setBonusAction({ kind: "void", row }); }}
              >
                Hủy
              </button>
            )}
          </div>
        )
      }
    ],
    []
  );

  const periodColumns: Column<PayrollPeriodItem>[] = useMemo(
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
        key: "baseSalary",
        header: "Lương",
        align: "right",
        render: (row) => <span className="whitespace-nowrap text-[length:var(--text-sm)] text-[var(--color-text)]">{formatVND(row.baseSalary)}</span>
      },
      {
        key: "totalBonus",
        header: "Thưởng",
        align: "right",
        render: (row) => <span className="whitespace-nowrap text-[length:var(--text-sm)] text-[var(--color-text)]">{formatVND(row.totalBonus)}</span>
      },
      {
        key: "netPay",
        header: "Tổng",
        align: "right",
        render: (row) => <span className="whitespace-nowrap text-[length:var(--text-sm)] font-semibold text-[var(--color-text)]">{formatVND(row.netPay)}</span>
      },
      {
        key: "bonuses",
        header: "Chi tiết thưởng",
        render: (row) =>
          row.bonuses.length === 0 ? (
            <span className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">—</span>
          ) : (
            <ul className="min-w-56 space-y-1.5">
              {row.bonuses.map((bonus) => (
                <li key={bonus.bonusId} className="text-[length:var(--text-xs)] leading-relaxed text-[var(--color-text)]">
                  <span className="font-medium">{categoryLabel(bonus.category)}</span>
                  {" · "}
                  <span className="whitespace-nowrap font-semibold tabular-nums">{formatVND(bonus.amount)}</span>
                  {" · "}
                  <span className="tabular-nums text-[var(--color-text-muted)]">{formatDay(bonus.awardedAt)}</span>
                  <span className="block whitespace-pre-wrap break-words text-[var(--color-text-muted)]">{bonus.reason}</span>
                </li>
              ))}
            </ul>
          )
      }
    ],
    []
  );

  const bonusActionMeta = bonusAction ? bonusDialogMeta(bonusAction.kind, bonusAction.row) : undefined;
  const periodStatus = periodData ? PERIOD_STATUS_META[periodData.status] ?? { label: periodData.status, variant: "neutral" as const } : undefined;
  const salaryIsFiltered = Boolean(salaryParams.get("search")) || salaryParams.get("period") !== currentPeriod();
  const bonusIsFiltered = ["search", "period", "status", "category"].some((key) => Boolean(bonusParams.get(key)));

  async function confirmBonusAction(input: { reason: string; password: string }) {
    if (!bonusAction) return;
    setActionBusy(true);
    setActionError("");
    try {
      const { kind, row } = bonusAction;
      if (kind === "approve") await payrollService.approveBonus(row.id, input.reason, input.password);
      else if (kind === "pay") await payrollService.payBonus(row.id, input.reason, input.password);
      else await payrollService.voidBonus(row.id, input.reason, input.password);
      setBonusAction(undefined);
      showToast(bonusActionMeta?.done ?? "Đã cập nhật khoản thưởng.", "success");
      reloadSalaries();
      reloadBonuses();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Không thực hiện được thao tác.");
    } finally {
      setActionBusy(false);
    }
  }

  async function confirmPeriodAction(input: { reason: string; password: string }) {
    if (!periodAction) return;
    setPeriodActionBusy(true);
    setPeriodActionError("");
    try {
      if (periodAction === "generate") {
        await payrollService.generatePeriod(viewedPeriod, input.reason, input.password);
      } else if (periodAction === "lock") {
        await payrollService.lockPeriod(viewedPeriod, input.reason, input.password);
      } else {
        await payrollService.payPeriod(viewedPeriod, input.reason, input.password);
      }
      const message = periodAction === "generate"
        ? `Đã tạo bảng lương kỳ ${viewedPeriod}.`
        : periodAction === "lock"
          ? `Đã khóa kỳ lương ${viewedPeriod}.`
          : `Đã đánh dấu kỳ lương ${viewedPeriod} đã chi.`;
      setPeriodAction(undefined);
      showToast(message, "success");
      reloadPeriod();
      reloadSalaries();
    } catch (cause) {
      setPeriodActionError(cause instanceof Error ? cause.message : "Không thực hiện được thao tác.");
    } finally {
      setPeriodActionBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Quản trị lương"
        title="Lương & Thưởng"
        description="Quản lý lịch sử lương, duyệt thưởng theo kỳ và chốt bảng lương tháng."
      />

      {lookupsError && <AdminAlert tone="danger">{lookupsError}</AdminAlert>}

      <div role="tablist" aria-label="Lương và thưởng" className="flex gap-1 overflow-x-auto border-b border-[var(--color-border)]">
        {TAB_LIST.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            id={`payroll-tab-${entry.id}`}
            aria-selected={tab === entry.id}
            aria-controls={`payroll-panel-${entry.id}`}
            tabIndex={tab === entry.id ? 0 : -1}
            onClick={() => setTab(entry.id)}
            onKeyDown={onTabKeyDown}
            className={`-mb-px shrink-0 whitespace-nowrap border-b-2 px-4 py-2.5 text-[length:var(--text-sm)] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)] ${
              tab === entry.id
                ? "border-[var(--color-primary)] text-[var(--color-primary)]"
                : "border-transparent text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
            }`}
          >
            {entry.label}
          </button>
        ))}
      </div>

      <section
        role="tabpanel"
        id="payroll-panel-salary"
        aria-labelledby="payroll-tab-salary"
        hidden={tab !== "salary"}
        className="space-y-4"
      >
        <AdminPanel padding="compact">
          <form ref={salaryFilterRef} className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end" onSubmit={searchSalaries}>
            <label className="min-w-0 flex-1 space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
              <span>Tìm nhân sự</span>
              <input type="search" name="search" autoComplete="off" maxLength={200} className={adminField} placeholder="Tên hoặc email…" />
            </label>
            <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)] sm:w-48">
              <span>Tháng thưởng</span>
              <input type="month" name="period" defaultValue={currentPeriod()} className={adminField} />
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
          isFiltered={salaryIsFiltered}
          onClearFilter={clearSalaryFilters}
          minWidth="66rem"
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
          <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
            <form ref={bonusFilterRef} className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end" onSubmit={searchBonuses}>
              <label className="min-w-48 flex-1 space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
                <span>Tìm khoản thưởng</span>
                <input type="search" name="search" autoComplete="off" maxLength={200} className={adminField} placeholder="Tên, email hoặc lý do…" />
              </label>
              <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)] sm:w-44">
                <span>Kỳ</span>
                <input type="month" name="period" className={adminField} />
              </label>
              <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)] sm:w-40">
                <span>Trạng thái</span>
                <select name="status" defaultValue="" className={adminField}>
                  <option value="">Tất cả</option>
                  {(Object.keys(BONUS_STATUS_META) as BonusStatus[]).map((status) => (
                    <option key={status} value={status}>{BONUS_STATUS_META[status].label}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)] sm:w-36">
                <span>Loại</span>
                <select name="category" defaultValue="" className={adminField}>
                  <option value="">Tất cả</option>
                  {BONUS_CATEGORIES.map((entry) => (
                    <option key={entry.value} value={entry.value}>{entry.label}</option>
                  ))}
                </select>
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
          isFiltered={bonusIsFiltered}
          onClearFilter={clearBonusFilters}
          minWidth="76rem"
          density={preferences.density}
        />
      </section>

      <section
        role="tabpanel"
        id="payroll-panel-period"
        aria-labelledby="payroll-tab-period"
        hidden={tab !== "period"}
        className="space-y-4"
      >
        <AdminPanel padding="compact">
          <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={viewPeriod}>
            <label className="space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)] sm:w-56">
              <span>Tháng lương</span>
              <input
                type="month"
                name="period"
                value={periodInput}
                onChange={(event) => setPeriodInput(event.target.value)}
                className={adminField}
                required
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={adminButton} disabled={periodLoading}>Xem bảng lương</button>
            </div>
          </form>
        </AdminPanel>

        {periodData && periodStatus && (
          <AdminPanel padding="compact" className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[18px] font-semibold text-[var(--color-text)]">Kỳ lương {periodData.period}</h2>
                  <StatusTag variant={periodStatus.variant}>{periodStatus.label}</StatusTag>
                </div>
                <p className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
                  {periodData.itemCount} nhân sự
                  {periodData.generatedAt && ` · Tạo lúc ${formatDateTime(periodData.generatedAt)}`}
                  {periodData.lockedAt && ` · Khóa lúc ${formatDateTime(periodData.lockedAt)}`}
                  {periodData.paidAt && ` · Đã chi lúc ${formatDateTime(periodData.paidAt)}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {periodData.status === "draft" && (
                  <>
                    <button
                      type="button"
                      className={adminButton}
                      onClick={() => { setPeriodActionError(""); setPeriodAction("generate"); }}
                    >
                      Tạo lại bảng lương
                    </button>
                    <button
                      type="button"
                      className={adminButton}
                      onClick={() => { setPeriodActionError(""); setPeriodAction("lock"); }}
                    >
                      Khóa kỳ
                    </button>
                  </>
                )}
                {periodData.status === "locked" && (
                  <button
                    type="button"
                    className={adminPrimary}
                    onClick={() => { setPeriodActionError(""); setPeriodAction("pay"); }}
                  >
                    Đánh dấu đã chi
                  </button>
                )}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <SummaryCard label="Tổng lương" value={formatVND(periodData.totalSalary)} />
              <SummaryCard label="Tổng thưởng" value={formatVND(periodData.totalBonus)} />
              <SummaryCard label="Tổng chi" value={formatVND(periodData.totalNetPay)} />
            </div>
          </AdminPanel>
        )}

        <DataTable<PayrollPeriodItem>
          columns={periodColumns}
          data={periodData?.items ?? []}
          keyExtractor={(row) => row.id}
          isLoading={periodLoading}
          error={periodError}
          onRetry={reloadPeriod}
          emptyTitle={periodMissing ? `Chưa có bảng lương kỳ ${viewedPeriod}` : "Bảng lương chưa có dữ liệu"}
          emptyDescription="Tạo bảng lương để chốt lương hiệu lực cuối kỳ và tổng thưởng đã duyệt/đã chi."
          emptyAction={
            <button
              type="button"
              className={adminPrimary}
              onClick={() => { setPeriodActionError(""); setPeriodAction("generate"); }}
            >
              Tạo bảng lương
            </button>
          }
          minWidth="64rem"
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

      {salaryHistoryTarget && (
        <SalaryHistoryDrawer
          key={salaryHistoryTarget.userId}
          row={salaryHistoryTarget}
          onClose={() => setSalaryHistoryTarget(undefined)}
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

      {bonusAction && bonusActionMeta && (
        <AdminActionDialog
          isOpen
          title={bonusActionMeta.title}
          description={bonusActionMeta.description}
          confirmLabel={bonusActionMeta.confirmLabel}
          destructive={bonusActionMeta.destructive}
          busy={actionBusy}
          error={actionError}
          onClose={() => {
            setBonusAction(undefined);
            setActionError("");
          }}
          onConfirm={confirmBonusAction}
        />
      )}

      {periodAction && (
        <AdminActionDialog
          isOpen
          title={periodDialogMeta(periodAction, viewedPeriod).title}
          description={periodDialogMeta(periodAction, viewedPeriod).description}
          confirmLabel={periodDialogMeta(periodAction, viewedPeriod).confirmLabel}
          busy={periodActionBusy}
          error={periodActionError}
          onClose={() => {
            setPeriodAction(undefined);
            setPeriodActionError("");
          }}
          onConfirm={confirmPeriodAction}
        />
      )}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)] p-3">
      <p className="text-[length:var(--text-xs)] font-semibold uppercase tracking-[0.08em] text-[var(--color-text-muted)]">{label}</p>
      <p className="mt-1 break-words text-[18px] font-semibold tabular-nums text-[var(--color-text)]">{value}</p>
    </div>
  );
}

function bonusDialogMeta(kind: BonusActionKind, row: PayrollBonusRow) {
  const summary = `${row.fullName || "—"} · ${row.period} · ${categoryLabel(row.category)} · ${formatVND(row.amount)}`;
  if (kind === "approve") {
    return {
      title: "Duyệt khoản thưởng",
      description: `${summary} · ${row.reason}`,
      confirmLabel: "Duyệt khoản thưởng",
      destructive: false,
      done: "Đã duyệt khoản thưởng."
    };
  }
  if (kind === "pay") {
    return {
      title: "Xác nhận đã chi khoản thưởng",
      description: `${summary} · ${row.reason}`,
      confirmLabel: "Đánh dấu đã chi",
      destructive: false,
      done: "Đã đánh dấu khoản thưởng đã chi."
    };
  }
  return {
    title: "Hủy khoản thưởng",
    description: `${summary} · ${row.reason}`,
    confirmLabel: "Hủy khoản thưởng",
    destructive: true,
    done: "Đã hủy khoản thưởng."
  };
}

function periodDialogMeta(kind: PeriodActionKind, period: string) {
  if (kind === "generate") {
    return {
      title: "Tạo bảng lương",
      description: `Tạo/cập nhật bảng lương nháp kỳ ${period} từ lương hiệu lực cuối kỳ và thưởng đã duyệt/đã chi.`,
      confirmLabel: "Tạo bảng lương"
    };
  }
  if (kind === "lock") {
    return {
      title: "Khóa kỳ lương",
      description: `Khóa kỳ ${period}? Sau khi khóa không thể sửa bảng lương hoặc thay đổi thưởng trong kỳ.`,
      confirmLabel: "Khóa kỳ"
    };
  }
  return {
    title: "Đánh dấu đã chi",
    description: `Xác nhận kỳ lương ${period} đã được chi trả?`,
    confirmLabel: "Đánh dấu đã chi"
  };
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
  const [effectiveFrom, setEffectiveFrom] = useState(() => clinicDate());
  const [latestEffectiveFrom, setLatestEffectiveFrom] = useState<string | null>(row.salaryEffectiveFrom);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const noteTouchedRef = useRef(false);
  const effectiveTouchedRef = useRef(false);
  const effectiveFromRef = useRef(effectiveFrom);
  const prefilledRef = useRef(false);
  const minEffectiveFrom = latestEffectiveFrom ?? row.salaryEffectiveFrom;
  const numericSalary = Number(baseSalary);
  const preview = baseSalary.trim() !== "" && Number.isFinite(numericSalary) && numericSalary >= 0
    ? formatVND(numericSalary)
    : "Chưa nhập";

  useEffect(() => {
    const controller = new AbortController();
    payrollService.salaryHistory(row.userId, controller.signal)
      .then((entries) => {
        if (controller.signal.aborted || prefilledRef.current) return;
        prefilledRef.current = true;
        const latest = entries.reduce<StaffSalaryHistoryEntry | null>(
          (best, entry) => (!best || entry.effectiveFrom > best.effectiveFrom ? entry : best),
          null
        );
        if (!latest) return;
        setLatestEffectiveFrom(latest.effectiveFrom);
        const currentDate = effectiveFromRef.current;
        const nextDate = !effectiveTouchedRef.current && latest.effectiveFrom > currentDate
          ? latest.effectiveFrom
          : currentDate;
        if (nextDate !== currentDate) {
          effectiveFromRef.current = nextDate;
          setEffectiveFrom(nextDate);
        }
        if (!noteTouchedRef.current) {
          const matching = entries.find((entry) => entry.effectiveFrom === nextDate) ?? latest;
          setNote(matching.note ?? "");
        }
      })
      .catch(() => undefined); // ponytail: lỗi tải lịch sử không chặn sửa lương; hiển thị mốc từ danh sách
    return () => controller.abort();
  }, [row.userId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (baseSalary.trim() === "" || !Number.isFinite(numericSalary) || numericSalary < 0 || numericSalary > 1_000_000_000_000) {
      setError("Vui lòng nhập lương cơ bản hợp lệ (từ 0 đến 1.000.000.000.000).");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom.trim())) {
      setError("Vui lòng chọn ngày hiệu lực hợp lệ.");
      return;
    }
    if (minEffectiveFrom && effectiveFrom.trim() < minEffectiveFrom) {
      setError(`Ngày hiệu lực không được trước mốc lương mới nhất (${formatDay(minEffectiveFrom)}).`);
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
      await payrollService.setSalary(
        row.userId,
        {
          baseSalary: numericSalary,
          effectiveFrom: effectiveFrom.trim(),
          note: note.trim() || null,
          reason: reason.trim()
        },
        password
      );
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
            <span>Ngày hiệu lực <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
            <input
              className={adminField}
              type="date"
              name="effectiveFrom"
              autoComplete="off"
              required
              min={minEffectiveFrom ?? undefined}
              value={effectiveFrom}
              onChange={(event) => {
                effectiveTouchedRef.current = true;
                effectiveFromRef.current = event.target.value;
                setEffectiveFrom(event.target.value);
                if (error) setError("");
              }}
            />
            {minEffectiveFrom && (
              <span className="block text-[length:var(--text-xs)] font-normal text-[var(--color-text-muted)]">
                Mốc hiện tại: từ {formatDay(minEffectiveFrom)}. Không chọn ngày trước mốc này.
              </span>
            )}
          </label>
          <label className="block space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Ghi chú</span>
            <textarea
              className="ui-field min-h-16 resize-y"
              name="note"
              autoComplete="off"
              maxLength={500}
              value={note}
              onChange={(event) => {
                noteTouchedRef.current = true;
                setNote(event.target.value);
                if (error) setError("");
              }}
            />
          </label>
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

function SalaryHistoryDrawer({ row, onClose }: {
  row: PayrollStaffRow;
  onClose: () => void;
}) {
  const [entries, setEntries] = useState<StaffSalaryHistoryEntry[]>();
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    payrollService.salaryHistory(row.userId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setEntries(data);
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      });
    return () => controller.abort();
  }, [row.userId]);

  return (
    <Drawer
      isOpen
      onClose={onClose}
      title="Lịch sử lương"
      description={`${row.fullName} · ${row.email}`}
      placement="right"
    >
      {error ? (
        <AdminAlert tone="danger">{error}</AdminAlert>
      ) : !entries ? (
        <p role="status" className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">Đang tải lịch sử lương…</p>
      ) : entries.length === 0 ? (
        <p className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">Chưa có lịch sử lương.</p>
      ) : (
        <ol className="space-y-3">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)] p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-[length:var(--text-base)] font-semibold tabular-nums text-[var(--color-text)]">{formatVND(entry.baseSalary)}</p>
                <p className="text-[length:var(--text-xs)] tabular-nums text-[var(--color-text-muted)]">
                  Từ {formatDay(entry.effectiveFrom)}
                  {entry.effectiveTo ? ` đến ${formatDay(entry.effectiveTo)}` : " · Hiện tại"}
                </p>
              </div>
              {entry.note && (
                <p className="mt-1.5 whitespace-pre-wrap break-words text-[length:var(--text-sm)] text-[var(--color-text)]">{entry.note}</p>
              )}
              <p className="mt-1 text-[length:var(--text-xs)] text-[var(--color-text-muted)]">Ghi nhận lúc {formatDateTime(entry.createdAt)}</p>
            </li>
          ))}
        </ol>
      )}
      <div className="flex justify-end pt-4">
        <button type="button" className="ui-button" onClick={onClose}>Đóng</button>
      </div>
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
  const [category, setCategory] = useState<BonusCategory | "">(bonus?.category ?? "");
  const [period, setPeriod] = useState(bonus?.period ?? currentPeriod());
  const [reason, setReason] = useState(bonus?.reason ?? "");
  const [awardedDate, setAwardedDate] = useState(() => (bonus ? bonus.awardedAt.slice(0, 10) : clinicDate()));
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
    if (amount.trim() === "" || !Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > 1_000_000_000_000) {
      setError("Số tiền thưởng phải lớn hơn 0 và không vượt quá 1.000.000.000.000.");
      return;
    }
    if (!category) {
      setError("Vui lòng chọn loại thưởng.");
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(period.trim())) {
      setError("Vui lòng chọn kỳ thưởng hợp lệ (YYYY-MM).");
      return;
    }
    if (!reason.trim()) {
      setError("Vui lòng nhập lý do thưởng.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(awardedDate.trim())) {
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
      const payload = {
        amount: numericAmount,
        category,
        reason: reason.trim(),
        period: period.trim(),
        awardedAt: awardedDate.trim()
      };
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
      description={bonus ? `${bonus.fullName} · ${bonus.email}` : "Chọn nhân sự, số tiền, loại và kỳ thưởng."}
      placement="right"
    >
      <form className="space-y-4" onSubmit={(event) => void submit(event)} aria-busy={saving}>
        <fieldset disabled={saving} className="space-y-4">
          <div className="space-y-1">
            <span className="block text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
              Nhân sự <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span>
            </span>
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
          </div>
          <label className="block space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
            <span>Số tiền (VNĐ) <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
            <input
              className={adminField}
              type="number"
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              min={0}
              max={1_000_000_000_000}
              step={1000}
              required
              value={amount}
              onChange={(event) => { setAmount(event.target.value); if (error) setError(""); }}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
              <span>Loại thưởng <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
              <select
                className={adminField}
                name="category"
                required
                value={category}
                onChange={(event) => { setCategory(event.target.value as BonusCategory | ""); if (error) setError(""); }}
              >
                <option value="">Chọn loại</option>
                {BONUS_CATEGORIES.map((entry) => (
                  <option key={entry.value} value={entry.value}>{entry.label}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
              <span>Kỳ thưởng <span className="text-[length:var(--text-xs)] font-normal text-[var(--color-danger)]">(bắt buộc)</span></span>
              <input
                className={adminField}
                type="month"
                name="period"
                required
                value={period}
                onChange={(event) => { setPeriod(event.target.value); if (error) setError(""); }}
              />
            </label>
          </div>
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
