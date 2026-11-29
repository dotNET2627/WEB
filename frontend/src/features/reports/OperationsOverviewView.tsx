"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { useAuth } from "@/hooks/useAuth";
import { apiClient } from "@/lib/api-client";
import { clinicDate, formatDateTime, formatVND } from "@/lib/format";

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

const formatNumber = new Intl.NumberFormat("vi-VN");
const appointmentCount = (branch: BranchOverview) => Object.values(branch.appointments).reduce((sum, count) => sum + count, 0);

export function OperationsOverviewView({ admin = false }: { admin?: boolean }) {
  const { user, isLoading, hasPermission } = useAuth();
  if (isLoading) return <p role="status">Đang kiểm tra quyền xem báo cáo…</p>;
  if (!hasPermission("reports.view")) return <p role="alert">Bạn chưa có quyền xem báo cáo vận hành.</p>;
  if (!admin && !user?.activeClinicId) return <p>Chọn chi nhánh để xem báo cáo vận hành.</p>;
  return <OverviewData admin={admin} key={admin ? "all" : user?.activeClinicId} />;
}

function OverviewData({ admin }: { admin: boolean }) {
  const [date, setDate] = useState(clinicDate);
  const [clinic, setClinic] = useState("");
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Overview>();
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const path = admin ? "/api/v1/admin/dashboard/summary" : "/api/v1/reports/overview";
    apiClient.get<Overview>(`${path}?${new URLSearchParams({ date })}`, { signal: controller.signal }).then((data) => {
        if (controller.signal.aborted) return;
        setResult(data);
        setError("");
      }).catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message);
      }).finally(() => {
        if (!controller.signal.aborted) setRefreshing(false);
      });
    return () => controller.abort();
  }, [admin, date, revision]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        setRefreshing(true);
        setRevision((value) => value + 1);
      }
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const current = result?.date === date ? result : undefined;
  const branches = current?.branches.filter((branch) => !clinic || branch.clinicId === clinic) ?? [];
  const sum = (value: (branch: BranchOverview) => number) => branches.reduce((total, branch) => total + value(branch), 0);
  const panel = clsx("rounded-xl border p-4", admin
    ? "border-slate-700 bg-slate-900" : "border-[var(--color-border)] bg-[var(--color-surface)]");
  const muted = admin ? "text-slate-300" : "text-[var(--color-text-muted)]";
  const field = clsx("rounded-lg border px-3 py-2 text-sm focus-visible:outline-2", admin
    ? "border-slate-600 bg-slate-950 text-white [color-scheme:dark]"
    : "border-[var(--color-border)] bg-[var(--color-surface)]");

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{admin ? "Tổng quan toàn chuỗi" : "Tổng quan chi nhánh"}</h1>
      <div className={clsx(panel, "flex flex-wrap items-end justify-between gap-3")}>
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Ngày báo cáo
            <input type="date" required className={field} value={date} onChange={(event) => {
              if (!event.target.value) return;
              setError("");
              if (event.target.value !== date) setRefreshing(true);
              setDate(event.target.value);
            }} />
          </label>
          {admin && (
            <label className="flex flex-col gap-1 text-sm font-medium">
              Chi nhánh
              <select className={field} value={clinic} onChange={(event) => setClinic(event.target.value)}>
                <option value="">Tất cả chi nhánh</option>
                {result?.branches.map((branch) => <option key={branch.clinicId} value={branch.clinicId}>{branch.clinicName}</option>)}
              </select>
            </label>
          )}
        </div>
        <div className={clsx("flex flex-wrap items-center gap-3 text-sm", muted)}>
          {current && <span>Cập nhật {formatDateTime(current.updatedAt)}</span>}
          <button type="button" className={field} disabled={refreshing} onClick={() => {
            setRefreshing(true);
            setRevision((value) => value + 1);
          }}>
            {refreshing ? "Đang tải…" : "Làm mới"}
          </button>
        </div>
      </div>
      {error && <p className={admin ? "text-red-300" : "text-red-700"} role="alert">{error}</p>}
      {!current && !error && <p role="status">Đang tải báo cáo vận hành…</p>}
      {current && branches.length === 0 && <p className={panel}>Chưa có chi nhánh trong báo cáo.</p>}
      {current && branches.length > 0 && (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Lịch hẹn", value: formatNumber.format(sum(appointmentCount)) },
              { label: "Thực thu trong ngày", value: formatVND(sum((branch) => branch.totalCollected)) },
              { label: "Đang khám", value: formatNumber.format(sum((branch) => branch.inProgress)) },
              { label: "Cảnh báo kho hiện tại", value: formatNumber.format(sum((branch) => branch.lowStockItems + branch.expiringBatches)) }
            ].map(({ label, value }) => (
              <div key={label} className={panel}>
                <dt className={clsx("text-sm", muted)}>{label}</dt>
                <dd className="mt-2 text-2xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <section className={panel}>
            <h2 className="mb-3 font-semibold">Trạng thái lịch hẹn</h2>
            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {Object.entries(statusLabels).map(([key, label]) => (
                <div className="flex items-baseline justify-between gap-3 text-sm" key={key}>
                  <dt className={muted}>{label}</dt>
                  <dd className="font-semibold tabular-nums">{formatNumber.format(sum((branch) => branch.appointments[key] ?? 0))}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className={panel}>
            <h2 className="mb-3 font-semibold">{admin ? "Chỉ số theo chi nhánh" : branches[0].clinicName}</h2>
            <div className="overflow-x-auto">
              <table className="min-w-[50rem] w-full text-left text-sm">
                <thead className={muted}>
                  <tr>
                    <th scope="col" className="py-2 pr-4">Chi nhánh</th>
                    <th scope="col" className="px-3 text-right">Hoàn thành</th>
                    <th scope="col" className="px-3 text-right">Tỷ lệ hủy</th>
                    <th scope="col" className="px-3 text-right">Thực thu</th>
                    <th scope="col" className="px-3 text-right">Công nợ hiện tại</th>
                    <th scope="col" className="px-3 text-right">Vật tư tồn thấp</th>
                    <th scope="col" className="pl-3 text-right">Lô sắp hết hạn</th>
                  </tr>
                </thead>
                <tbody className={clsx("divide-y tabular-nums", admin ? "divide-slate-700" : "divide-[var(--color-border)]")}>
                  {branches.map((branch) => {
                    const count = appointmentCount(branch);
                    return (
                      <tr key={branch.clinicId}>
                        <th scope="row" className="py-3 pr-4 font-medium">
                          {branch.clinicName}
                          {!branch.isActive && <span className={clsx("block text-xs", muted)}>Ngừng hoạt động</span>}
                        </th>
                        <td className="px-3 text-right">{branch.completedVisits}</td>
                        <td className="px-3 text-right">{count ? `${formatNumber.format(Math.round(branch.cancelledAppointments * 1000 / count) / 10)}%` : "—"}</td>
                        <td className="px-3 text-right">{formatVND(branch.totalCollected)}</td>
                        <td className="px-3 text-right">{formatVND(branch.outstandingAmount)}</td>
                        <td className="px-3 text-right">{branch.lowStockItems}</td>
                        <td className="pl-3 text-right">{branch.expiringBatches}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
