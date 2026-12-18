"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  Minus,
  PackageSearch,
  RefreshCw,
  Wallet
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { clinicDate, formatDateTime, formatVND } from "@/lib/format";
import { AdminAlert, AdminPageHeader, AdminPanel } from "@/components/admin/admin-ui";
import {
  adminDashboardService,
  type AdminOverviewResult
} from "@/services/admin-dashboard-service";
import { formatChartNumber, percentChange } from "./dashboard/admin-chart-theme";
import {
  AppointmentStatusDonut,
  AppointmentsLineChart,
  BranchRevenueColumnChart,
  CollectedAreaChart
} from "./dashboard/AdminDashboardCharts";
import { AdminBranchMatrix } from "./dashboard/AdminBranchMatrix";

type RangePreset = "today" | "7d" | "30d" | "month" | "custom";

const PRESETS: ReadonlyArray<{ id: RangePreset; label: string }> = [
  { id: "today", label: "Hôm nay" },
  { id: "7d", label: "7 ngày" },
  { id: "30d", label: "30 ngày" },
  { id: "month", label: "Tháng này" },
  { id: "custom", label: "Tùy chọn" }
];

function shiftDate(dateKey: string, deltaDays: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + deltaDays)).toISOString().slice(0, 10);
}

function presetRange(preset: Exclude<RangePreset, "custom">, today: string) {
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "7d":
      return { from: shiftDate(today, -6), to: today };
    case "30d":
      return { from: shiftDate(today, -29), to: today };
    case "month":
      return { from: `${today.slice(0, 8)}01`, to: today };
  }
}

function daysInclusive(from: string, to: string): number {
  const [fromYear, fromMonth, fromDay] = from.split("-").map(Number);
  const [toYear, toMonth, toDay] = to.split("-").map(Number);
  return Math.round(
    (Date.UTC(toYear, toMonth - 1, toDay) - Date.UTC(fromYear, fromMonth - 1, fromDay)) / 86_400_000
  ) + 1;
}

function validateCustomRange(from: string, to: string): string {
  if (!from || !to) return "Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.";
  if (from > to) return "Ngày bắt đầu không được sau ngày kết thúc.";
  if (daysInclusive(from, to) > 90) return "Khoảng thời gian tối đa 90 ngày.";
  return "";
}

export function AdminDashboardView() {
  const { isLoading: authLoading, hasPermission } = useAuth();

  if (authLoading) {
    return (
      <div
        role="status"
        aria-label="Đang tải báo cáo"
        className="h-40 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse"
      />
    );
  }
  if (!hasPermission("reports.view")) {
    return <AdminAlert tone="danger">Bạn chưa có quyền xem báo cáo vận hành.</AdminAlert>;
  }
  return <AdminDashboardData />;
}

function AdminDashboardData() {
  const [today] = useState(() => clinicDate());
  const [preset, setPreset] = useState<RangePreset>("7d");
  const [from, setFrom] = useState(() => shiftDate(today, -6));
  const [to, setTo] = useState(today);
  const [clinic, setClinic] = useState("");
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<AdminOverviewResult>();
  const [clinicOptions, setClinicOptions] = useState<Array<{ clinicId: string; clinicName: string }>>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const lastKeyRef = useRef("");
  const requestIdRef = useRef(0);
  const fromId = useId();
  const toId = useId();
  const clinicId = useId();
  const rangeErrorId = useId();

  const rangeError = preset === "custom" ? validateCustomRange(from, to) : "";

  useEffect(() => {
    if (rangeError) {
      requestIdRef.current += 1;
      setRefreshing(false);
      setLoading(false);
      return;
    }

    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    const controller = new AbortController();
    const key = `${from}|${to}|${clinic}`;
    if (lastKeyRef.current !== key) {
      lastKeyRef.current = key;
      setResult(undefined);
      setLoading(true);
    }
    setError("");
    setRefreshing(true);

    adminDashboardService
      .getOverview({ from, to, clinicId: clinic || undefined }, controller.signal)
      .then((data) => {
        if (requestIdRef.current !== requestId || controller.signal.aborted) return;
        setResult(data);
        setError("");
        if (!clinic) {
          setClinicOptions(
            data.branches.map((branch) => ({ clinicId: branch.clinicId, clinicName: branch.clinicName }))
          );
        }
      })
      .catch((cause: unknown) => {
        if (requestIdRef.current !== requestId || controller.signal.aborted) return;
        setError(cause instanceof Error && cause.message ? cause.message : "Không thể tải tổng quan.");
      })
      .finally(() => {
        if (requestIdRef.current !== requestId || controller.signal.aborted) return;
        setLoading(false);
        setRefreshing(false);
      });

    return () => controller.abort();
  }, [from, to, clinic, revision, rangeError]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") setRevision((value) => value + 1);
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  function selectPreset(next: RangePreset) {
    setPreset(next);
    if (next === "custom") return;
    const range = presetRange(next, today);
    setFrom(range.from);
    setTo(range.to);
  }

  function refresh() {
    setError("");
    if (!result) setLoading(true);
    setRevision((value) => value + 1);
  }

  const totals = result?.totals;
  const branches = result?.branches ?? [];
  const trend = result?.trend ?? [];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Giám sát toàn chuỗi"
        title="Tổng quan toàn chuỗi"
        description="Sức khỏe vận hành của tất cả chi nhánh theo kỳ đã chọn, so sánh với kỳ liền kề trước đó. Số liệu lấy trực tiếp từ hệ thống, không có ước lượng."
        actions={
          <button type="button" className="ui-button" disabled={refreshing || loading} onClick={refresh}>
            <RefreshCw size={16} className={refreshing ? "motion-safe:animate-spin" : ""} aria-hidden="true" />
            {refreshing ? "Đang tải…" : "Làm mới"}
          </button>
        }
      />

      <AdminPanel padding="compact">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
            <div role="group" aria-label="Kỳ báo cáo" className="flex flex-wrap gap-2">
              {PRESETS.map((item) => {
                const active = preset === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    className={active ? "ui-button-primary px-3" : "ui-button px-3"}
                    onClick={() => selectPreset(item.id)}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {preset === "custom" && (
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor={fromId}
                    className="text-[length:var(--text-sm)] font-medium text-[var(--color-text)]"
                  >
                    Từ ngày
                  </label>
                  <input
                    id={fromId}
                    type="date"
                    className="ui-field w-44"
                    value={from}
                    aria-invalid={Boolean(rangeError)}
                    aria-describedby={rangeError ? rangeErrorId : undefined}
                    onChange={(event) => setFrom(event.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor={toId}
                    className="text-[length:var(--text-sm)] font-medium text-[var(--color-text)]"
                  >
                    Đến ngày
                  </label>
                  <input
                    id={toId}
                    type="date"
                    className="ui-field w-44"
                    value={to}
                    aria-invalid={Boolean(rangeError)}
                    aria-describedby={rangeError ? rangeErrorId : undefined}
                    onChange={(event) => setTo(event.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label
                htmlFor={clinicId}
                className="text-[length:var(--text-sm)] font-medium text-[var(--color-text)]"
              >
                Chi nhánh
              </label>
              <select
                id={clinicId}
                className="ui-field min-w-52"
                value={clinic}
                onChange={(event) => setClinic(event.target.value)}
              >
                <option value="">Tất cả chi nhánh</option>
                {clinicOptions.map((branch) => (
                  <option key={branch.clinicId} value={branch.clinicId}>
                    {branch.clinicName}
                  </option>
                ))}
              </select>
            </div>

            <p className="text-[length:var(--text-xs)] text-[var(--color-text-muted)] sm:ml-auto sm:self-end sm:pb-2">
              {result ? `Cập nhật ${formatDateTime(result.updatedAt)}` : "Chưa có dữ liệu"}
            </p>
          </div>

          {rangeError && (
            <p id={rangeErrorId} role="alert" className="text-[length:var(--text-sm)] font-medium text-[var(--color-danger)]">
              {rangeError}
            </p>
          )}
        </div>
      </AdminPanel>

      {error && !rangeError && (
        <AdminAlert
          tone="danger"
          action={
            <button type="button" className="ui-button" onClick={refresh}>
              Thử lại
            </button>
          }
        >
          {error}
        </AdminAlert>
      )}

      {loading && !error && !rangeError && <DashboardSkeleton />}

      {!loading && result && branches.length === 0 && (
        <AdminPanel
          title="Chưa có dữ liệu chi nhánh trong kỳ"
          description="Không có chi nhánh hoặc số liệu phù hợp với bộ lọc hiện tại."
        >
          <p className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
            Chọn kỳ khác hoặc bỏ lọc chi nhánh để xem số liệu vận hành.
          </p>
        </AdminPanel>
      )}

      {result && totals && branches.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              icon={CalendarDays}
              label="Tổng lịch hẹn"
              value={formatChartNumber(totals.totalAppointments)}
              note={`Hoàn thành ${formatChartNumber(totals.completedVisits)} · Hủy ${formatChartNumber(totals.cancelledAppointments)} · Vắng ${formatChartNumber(totals.noShowAppointments)}`}
              delta={{ current: totals.totalAppointments, previous: result.previousTotals.totalAppointments }}
            />
            <KpiCard
              icon={Banknote}
              label="Thực thu"
              value={formatVND(totals.totalCollected)}
              note="Đã thu trong kỳ"
              delta={{ current: totals.totalCollected, previous: result.previousTotals.totalCollected }}
            />
            <KpiCard
              icon={Wallet}
              label="Công nợ hiện tại"
              value={formatVND(totals.outstandingAmount)}
              note="Tại thời điểm hiện tại"
            />
            <KpiCard
              icon={PackageSearch}
              label="Cảnh báo kho hiện tại"
              value={formatChartNumber(totals.lowStockItems + totals.expiringBatches)}
              note={`Tồn thấp ${formatChartNumber(totals.lowStockItems)} · Lô cận hạn ${formatChartNumber(totals.expiringBatches)}`}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-4 xl:[&>section]:h-full">
              <AppointmentStatusDonut branches={branches} />
            </div>
            <div className="min-w-0 xl:col-span-8 xl:[&>section]:h-full">
              <CollectedAreaChart trend={trend} />
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-6 xl:[&>section]:h-full">
              <AppointmentsLineChart trend={trend} />
            </div>
            <div className="min-w-0 xl:col-span-6 xl:[&>section]:h-full">
              <BranchRevenueColumnChart branches={branches} />
            </div>
          </div>

          <AdminBranchMatrix branches={branches} totals={totals} />
        </>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-6">
      <span className="sr-only">Đang tải tổng quan…</span>
      <div aria-hidden="true" className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="h-32 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse"
            />
          ))}
        </div>
        <div className="grid gap-4 xl:grid-cols-12">
          <div className="h-80 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse xl:col-span-4" />
          <div className="h-80 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse xl:col-span-8" />
        </div>
        <div className="grid gap-4 xl:grid-cols-12">
          <div className="h-80 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse xl:col-span-6" />
          <div className="h-80 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse xl:col-span-6" />
        </div>
        <div className="h-72 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse" />
      </div>
    </div>
  );
}

type KpiDelta = { current: number; previous: number };

function KpiDeltaLine({ current, previous }: KpiDelta) {
  const change = percentChange(current, previous);

  if (change === null) {
    return (
      <p className="mt-2 flex flex-wrap items-center gap-1 text-[length:var(--text-xs)] text-[var(--color-text-muted)]">
        <span className="font-semibold tabular-nums">—</span>
        <span>so với kỳ trước</span>
      </p>
    );
  }

  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  const tone =
    change > 0
      ? "text-[var(--status-success-fg)]"
      : change < 0
        ? "text-[var(--status-danger-fg)]"
        : "text-[var(--color-text-muted)]";
  const magnitude = change.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  const text = `${change > 0 ? "+" : ""}${magnitude}%`;

  return (
    <p className="mt-2 flex flex-wrap items-center gap-1 text-[length:var(--text-xs)] text-[var(--color-text-muted)]">
      <span className={`inline-flex items-center gap-0.5 font-semibold tabular-nums ${tone}`}>
        <Icon size={14} aria-hidden="true" />
        {text}
      </span>
      <span>so với kỳ trước</span>
    </p>
  );
}

function KpiCard({
  icon: Icon,
  label,
  value,
  note,
  delta
}: {
  icon: typeof CalendarDays;
  label: string;
  value: string;
  note: string;
  delta?: KpiDelta;
}) {
  return (
    <section
      aria-label={label}
      className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">{label}</p>
        <Icon size={18} className="shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-[var(--color-text)]">{value}</p>
      <p className="mt-1 text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{note}</p>
      {delta && <KpiDeltaLine current={delta.current} previous={delta.previous} />}
    </section>
  );
}
