"use client";

import { useEffect, useMemo, useState } from "react";
import { Banknote, CalendarDays, PackageSearch, RefreshCw, Stethoscope } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { apiClient } from "@/lib/api-client";
import { clinicDate, formatDateTime, formatVND } from "@/lib/format";
import { useAdminPreferences } from "@/lib/admin-preferences";
import { AdminAlert, AdminPageHeader, AdminPanel } from "@/components/admin/admin-ui";
import { DataTable, type Column } from "@/components/ui/data-table";
import { StatusTag } from "@/components/ui/status-tag";

interface BranchOverview {
  clinicId: string;
  clinicName: string;
  isActive: boolean;
  appointments: Record<string, number>;
  totalCollected: number;
  completedVisits: number;
  cancelledAppointments: number;
  inProgress: number;
  lowStockItems: number;
  expiringBatches: number;
  outstandingAmount: number;
}

interface Overview {
  date: string;
  updatedAt: string;
  branches: BranchOverview[];
}

const statusLabels: Record<string, string> = {
  Pending: "Chờ xác nhận",
  Confirmed: "Đã xác nhận",
  CheckedIn: "Đã đến",
  InProgress: "Đang khám",
  Completed: "Hoàn thành",
  Cancelled: "Đã hủy",
  NoShow: "Vắng mặt"
};

const statusColors: Record<string, string> = {
  Pending: "bg-[var(--status-warning-fg)]",
  Confirmed: "bg-[var(--status-info-fg)]",
  CheckedIn: "bg-[var(--status-neutral-fg)]",
  InProgress: "bg-[var(--color-primary)]",
  Completed: "bg-[var(--status-success-fg)]",
  Cancelled: "bg-[var(--status-danger-fg)]",
  NoShow: "bg-[var(--status-neutral-fg)]"
};

const formatNumber = new Intl.NumberFormat("vi-VN");
const appointmentCount = (branch: BranchOverview) =>
  Object.values(branch.appointments).reduce((sum, count) => sum + count, 0);

export function AdminDashboardView() {
  const { isLoading: authLoading, hasPermission } = useAuth();

  if (authLoading) {
    return <div className="h-40 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse" aria-label="Đang tải báo cáo" />;
  }
  if (!hasPermission("reports.view")) {
    return <AdminAlert tone="danger">Bạn chưa có quyền xem báo cáo vận hành.</AdminAlert>;
  }
  return <AdminDashboardData />;
}

function AdminDashboardData() {
  const preferences = useAdminPreferences();
  const [date, setDate] = useState(clinicDate);
  const [clinic, setClinic] = useState("");
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Overview>();
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setRefreshing(true);
    apiClient.get<Overview>(`/api/v1/admin/dashboard/summary?${new URLSearchParams({ date })}`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setResult(data);
        setError("");
      })
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setRefreshing(false);
      });
    return () => controller.abort();
  }, [date, revision]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") setRevision((value) => value + 1);
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const current = result?.date === date ? result : undefined;
  const branches = useMemo(
    () => current?.branches.filter((branch) => !clinic || branch.clinicId === clinic) ?? [],
    [current, clinic]
  );
  const sum = (pick: (branch: BranchOverview) => number) =>
    branches.reduce((total, branch) => total + pick(branch), 0);
  const totalAppointments = sum(appointmentCount);
  const statusCounts = Object.keys(statusLabels).map((key) => ({
    key,
    label: statusLabels[key],
    count: sum((branch) => branch.appointments[key] ?? 0)
  }));
  const maxStatus = Math.max(1, ...statusCounts.map((item) => item.count));

  const columns: Column<BranchOverview>[] = [
    {
      key: "clinic",
      header: "Chi nhánh",
      render: (branch) => (
        <div className="space-y-1">
          <p className="font-medium text-[var(--color-text)]">{branch.clinicName}</p>
          {!branch.isActive && <StatusTag variant="neutral">Ngừng hoạt động</StatusTag>}
        </div>
      )
    },
    {
      key: "completed",
      header: "Hoàn thành",
      align: "right",
      render: (branch) => formatNumber.format(branch.completedVisits)
    },
    {
      key: "cancelRate",
      header: "Tỷ lệ hủy",
      align: "right",
      render: (branch) => {
        const count = appointmentCount(branch);
        return count
          ? `${formatNumber.format(Math.round(branch.cancelledAppointments * 1000 / count) / 10)}%`
          : "—";
      }
    },
    {
      key: "collected",
      header: "Thực thu",
      align: "right",
      render: (branch) => formatVND(branch.totalCollected)
    },
    {
      key: "outstanding",
      header: "Công nợ",
      align: "right",
      render: (branch) => formatVND(branch.outstandingAmount)
    },
    {
      key: "lowStock",
      header: "Tồn thấp",
      align: "right",
      render: (branch) => formatNumber.format(branch.lowStockItems)
    },
    {
      key: "expiring",
      header: "Lô hết hạn",
      align: "right",
      render: (branch) => formatNumber.format(branch.expiringBatches)
    }
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Giám sát toàn chuỗi"
        title="Tổng quan toàn chuỗi"
        description="Sức khỏe vận hành của tất cả chi nhánh trong ngày. Số liệu lấy trực tiếp từ hệ thống, không có ước lượng."
        actions={
          <button
            type="button"
            className="ui-button"
            disabled={refreshing}
            onClick={() => setRevision((value) => value + 1)}
          >
            <RefreshCw size={16} className={refreshing ? "motion-safe:animate-spin" : ""} aria-hidden="true" />
            {refreshing ? "Đang tải…" : "Làm mới"}
          </button>
        }
      />

      <AdminPanel padding="compact">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
              Ngày báo cáo
              <input
                type="date"
                required
                className="ui-field min-w-44"
                value={date}
                onChange={(event) => {
                  if (!event.target.value) return;
                  setError("");
                  setDate(event.target.value);
                }}
              />
            </label>
            <label className="flex flex-col gap-1 text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
              Chi nhánh
              <select className="ui-field min-w-52" value={clinic} onChange={(event) => setClinic(event.target.value)}>
                <option value="">Tất cả chi nhánh</option>
                {result?.branches.map((branch) => (
                  <option key={branch.clinicId} value={branch.clinicId}>{branch.clinicName}</option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-[length:var(--text-xs)] text-[var(--color-text-muted)]">
            {current ? `Cập nhật ${formatDateTime(current.updatedAt)}` : "Chưa có dữ liệu"}
          </p>
        </div>
      </AdminPanel>

      {error && <AdminAlert tone="danger" action={<button type="button" className="ui-button" onClick={() => setRevision((value) => value + 1)}>Thử lại</button>}>{error}</AdminAlert>}

      {!current && !error && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-32 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse" />
            ))}
          </div>
          <div className="h-44 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse" />
          <div className="h-64 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] motion-safe:animate-pulse" />
        </>
      )}

      {current && branches.length === 0 && (
        <AdminPanel title="Chưa có chi nhánh trong báo cáo" description="Không có chi nhánh phù hợp ngày hoặc bộ lọc hiện tại.">
          <p className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">Chọn ngày khác hoặc bỏ lọc chi nhánh để xem số liệu vận hành.</p>
        </AdminPanel>
      )}

      {current && branches.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={CalendarDays} label="Lịch hẹn" value={formatNumber.format(totalAppointments)} note="Tổng lịch hẹn trong ngày" />
            <Kpi icon={Banknote} label="Thực thu trong ngày" value={formatVND(sum((branch) => branch.totalCollected))} note="Đã thu theo hóa đơn" />
            <Kpi icon={Stethoscope} label="Đang khám" value={formatNumber.format(sum((branch) => branch.inProgress))} note="Ca đang diễn ra" />
            <Kpi icon={PackageSearch} label="Cảnh báo kho" value={formatNumber.format(sum((branch) => branch.lowStockItems + branch.expiringBatches))} note="Tồn thấp + lô sắp hết hạn" />
          </div>

          <AdminPanel title="Trạng thái lịch hẹn" description="Phân bố theo trạng thái trên các chi nhánh đang chọn.">
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {statusCounts.map((item) => (
                <li key={item.key} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-[length:var(--text-sm)]">
                    <span className="text-[var(--color-text-muted)]">{item.label}</span>
                    <span className="font-semibold tabular-nums text-[var(--color-text)]">{formatNumber.format(item.count)}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-muted)]" aria-hidden="true">
                    <div className={`h-full ${statusColors[item.key] ?? "bg-[var(--color-primary)]"}`} style={{ width: `${Math.round(item.count * 100 / maxStatus)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </AdminPanel>

          <AdminPanel title="Chỉ số theo chi nhánh" description="So sánh vận hành giữa các chi nhánh trong ngày.">
            <DataTable<BranchOverview>
              columns={columns}
              data={branches}
              keyExtractor={(branch) => branch.clinicId}
              totalCount={branches.length}
              page={1}
              pageSize={Math.max(1, branches.length)}
              minWidth="50rem"
              density={preferences.density}
              emptyTitle="Chưa có chi nhánh trong báo cáo"
              emptyDescription="Chọn ngày khác hoặc kiểm tra dữ liệu chi nhánh."
            />
          </AdminPanel>
        </>
      )}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, note }: { icon: typeof CalendarDays; label: string; value: string; note: string }) {
  return (
    <div className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">{label}</p>
        <Icon size={18} className="text-[var(--color-primary)]" aria-hidden="true" />
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-[var(--color-text)]">{value}</p>
      <p className="mt-1 text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{note}</p>
    </div>
  );
}
