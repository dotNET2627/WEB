"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, BarChart3, Stethoscope } from "lucide-react";
import { reportService } from "@/services/report-service";
import { clinicDate, formatVND } from "@/lib/format";
import type {
  DoctorRevenueItemDto,
  DoctorRevenueReportDto,
  FinancialDashboardPreset,
} from "@/types/report";

interface DoctorRevenueViewProps {
  clinicId: string;
}

function monthStart(dateStr: string): string {
  return `${dateStr.slice(0, 7)}-01`;
}

function lastMonthBounds(todayStr: string): { from: string; to: string } {
  const [y, m] = todayStr.split("-").map(Number);
  const firstOfThisMonth = new Date(Date.UTC(y, m - 1, 1));
  const lastOfPrevMonth = new Date(firstOfThisMonth.getTime() - 86_400_000);
  const firstOfPrevMonth = new Date(
    Date.UTC(lastOfPrevMonth.getUTCFullYear(), lastOfPrevMonth.getUTCMonth(), 1)
  );
  return {
    from: firstOfPrevMonth.toISOString().slice(0, 10),
    to: lastOfPrevMonth.toISOString().slice(0, 10),
  };
}

function formatDateKey(key: string): string {
  const parts = key.split("-");
  if (parts.length === 2) return `${parts[1]}/${parts[0]}`;
  if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
  return key;
}

export function DoctorRevenueView({ clinicId }: DoctorRevenueViewProps) {
  const [data, setData] = useState<DoctorRevenueReportDto | null>(null);
  const [doctorOptions, setDoctorOptions] = useState<DoctorRevenueItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dateFilter, setDateFilter] = useState<FinancialDashboardPreset>("thisMonth");
  const [fromDate, setFromDate] = useState(() => monthStart(clinicDate()));
  const [toDate, setToDate] = useState(clinicDate);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("");

  const setQuickRange = (range: FinancialDashboardPreset) => {
    setDateFilter(range);
    const today = clinicDate();
    const calendarDate = new Date(today);
    const daysAgo = (days: number) => {
      calendarDate.setUTCDate(calendarDate.getUTCDate() - days);
      return calendarDate.toISOString().slice(0, 10);
    };
    if (range === "today") {
      setFromDate(today);
      setToDate(today);
    } else if (range === "last7days") {
      setFromDate(daysAgo(6));
      setToDate(today);
    } else if (range === "thisMonth") {
      setFromDate(monthStart(today));
      setToDate(today);
    } else if (range === "lastMonth") {
      const prev = lastMonthBounds(today);
      setFromDate(prev.from);
      setToDate(prev.to);
    } else if (range === "thisYear") {
      setFromDate(`${today.slice(0, 4)}-01-01`);
      setToDate(today);
    }
  };

  useEffect(() => {
    if (!clinicId) return;
    if (fromDate > toDate) {
      setError("Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.");
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    reportService
      .getDoctorRevenue(
        {
          preset: dateFilter,
          ...(dateFilter === "custom" ? { from: fromDate, to: toDate } : {}),
          ...(selectedDoctorId ? { doctorId: selectedDoctorId } : {}),
        },
        controller.signal
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setData(res);
        if (!selectedDoctorId) {
          setDoctorOptions(res.doctors);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error(err);
        setError("Không thể tải thống kê doanh thu bác sĩ. Vui lòng thử lại.");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [clinicId, dateFilter, fromDate, toDate, selectedDoctorId]);

  const hasUnattributed = Boolean(
    data &&
      (data.summary.unattributedTreatmentCount > 0 ||
        data.summary.unattributedCompletedValue !== 0 ||
        data.summary.unattributedInvoiced !== 0 ||
        data.summary.unattributedCollected !== 0 ||
        data.summary.unattributedRefunded !== 0)
  );

  const hasChartValues = Boolean(
    data?.chartData.some((d) => d.invoicedAmount !== 0 || d.collectedAmount !== 0)
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Doanh thu y bác sĩ</h1>
        <p className="mt-0.5 text-sm text-gray-500">
          Thống kê giá trị điều trị hoàn thành, doanh thu hóa đơn, thực thu và hoàn tiền theo từng bác sĩ
        </p>
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "today", label: "Hôm nay" },
              { id: "last7days", label: "7 ngày qua" },
              { id: "thisMonth", label: "Tháng này" },
              { id: "lastMonth", label: "Tháng trước" },
              { id: "thisYear", label: "Năm nay" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setQuickRange(p.id as FinancialDashboardPreset)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  dateFilter === p.id
                    ? "bg-brand text-white shadow-xs"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid w-full gap-3 sm:w-auto sm:grid-cols-3">
            <label className="min-w-0 text-sm font-medium text-slate-700">
              Bác sĩ
              <select
                value={selectedDoctorId}
                onChange={(e) => setSelectedDoctorId(e.target.value)}
                className="ui-field mt-1 w-full min-w-0"
              >
                <option value="">Tất cả bác sĩ</option>
                {doctorOptions.map((d) => (
                  <option key={d.doctorId} value={d.doctorId}>
                    {d.doctorName}
                  </option>
                ))}
              </select>
            </label>

            <label className="min-w-0 text-sm font-medium text-slate-700">
              Từ ngày
              <input
                type="date"
                value={fromDate}
                className="ui-field mt-1 w-full min-w-0"
                onChange={(e) => {
                  setDateFilter("custom");
                  setFromDate(e.target.value);
                }}
              />
            </label>

            <label className="min-w-0 text-sm font-medium text-slate-700">
              Đến ngày
              <input
                type="date"
                value={toDate}
                className="ui-field mt-1 w-full min-w-0"
                onChange={(e) => {
                  setDateFilter("custom");
                  setToDate(e.target.value);
                }}
              />
            </label>
          </div>
        </div>
      </div>

      {loading ? (
        <div
          role="status"
          className="rounded-2xl border border-gray-200 bg-white p-12 text-center text-gray-400"
        >
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-3 border-blue-600 border-t-transparent" />
          <p className="mt-2 text-sm font-medium">Đang tổng hợp doanh thu y bác sĩ...</p>
        </div>
      ) : error || !data ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-red-700"
        >
          {error || "Không có dữ liệu"}
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-teal-800">
                  Giá trị điều trị
                </span>
                <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[11px] font-semibold text-teal-800">
                  {data.summary.totalCompletedTreatments} ca
                </span>
              </div>
              <p className="mt-2 text-2xl font-black text-teal-700 tabular-nums">
                {formatVND(data.summary.totalCompletedValue)}
              </p>
              <p className="mt-1 text-[11px] text-teal-700">Thủ thuật đã hoàn thành</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Doanh thu hóa đơn
              </span>
              <p className="mt-2 text-2xl font-black text-slate-900 tabular-nums">
                {formatVND(data.summary.totalInvoiced)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">Hóa đơn hợp lệ trong kỳ</p>
            </div>

            <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 shadow-xs">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-800">
                Thực thu trong kỳ
              </span>
              <p className="mt-2 text-2xl font-black text-blue-700 tabular-nums">
                {formatVND(data.summary.totalCollected)}
              </p>
              <p className="mt-1 text-[11px] text-blue-700">Đã trừ hoàn tiền</p>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 shadow-xs">
              <span className="text-xs font-bold uppercase tracking-wider text-rose-800">
                Hoàn tiền trong kỳ
              </span>
              <p className="mt-2 text-2xl font-black text-rose-700 tabular-nums">
                {formatVND(data.summary.totalRefunded)}
              </p>
              <p className="mt-1 text-[11px] text-rose-700">Tổng giá trị đã hoàn</p>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                  Chưa gán bác sĩ
                </span>
                {data.summary.dataIntegrityWarningsCount > 0 && (
                  <span
                    title="Có giao dịch sai lệch phân bổ đã tự động chuyển về Unattributed"
                    className="inline-flex items-center gap-1 rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900"
                  >
                    <AlertTriangle className="size-3" />
                    {data.summary.dataIntegrityWarningsCount}
                  </span>
                )}
              </div>
              <p className="mt-2 text-2xl font-black text-amber-700 tabular-nums">
                {formatVND(data.summary.unattributedCollected)}
              </p>
              <p className="mt-1 text-[11px] text-amber-700">
                HĐ: {formatVND(data.summary.unattributedInvoiced)} · ĐT:{" "}
                {formatVND(data.summary.unattributedCompletedValue)} (
                {data.summary.unattributedTreatmentCount} ca)
              </p>
            </div>
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <section
              className="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white p-5 shadow-xs lg:col-span-6"
              aria-label="So sánh doanh thu bác sĩ"
            >
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-gray-800">
                <Stethoscope className="size-4 text-teal-700" />
                So sánh doanh thu theo bác sĩ
              </h2>
              {data.doctors.length > 0 ? (
                <div className="mt-4 h-72 min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.doctors}
                      layout="vertical"
                      margin={{ left: 16, right: 16, top: 8, bottom: 0 }}
                    >
                      <CartesianGrid horizontal={false} stroke="#e5eaf1" strokeDasharray="4 3" />
                      <XAxis
                        type="number"
                        tick={{ fill: "#64748b", fontSize: 11 }}
                        tickFormatter={(v: number) =>
                          Math.abs(v) >= 1_000_000
                            ? `${(v / 1_000_000).toFixed(1)}tr`
                            : Math.abs(v) >= 1_000
                              ? `${Math.round(v / 1_000)}k`
                              : String(v)
                        }
                      />
                      <YAxis
                        type="category"
                        dataKey="doctorName"
                        width={120}
                        tick={{ fill: "#334155", fontSize: 12 }}
                      />
                      <Tooltip
                        isAnimationActive={false}
                        formatter={(value) => formatVND(Number(value ?? 0))}
                        contentStyle={{ borderRadius: 10, fontSize: 12 }}
                      />
                      <Bar
                        name="Thực thu"
                        dataKey="collectedAmount"
                        fill="#2563eb"
                        barSize={16}
                        radius={[0, 4, 4, 0]}
                        isAnimationActive={false}
                      />
                      <Bar
                        name="Hóa đơn"
                        dataKey="invoicedAmount"
                        fill="#0f766e"
                        barSize={16}
                        radius={[0, 4, 4, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex min-h-64 flex-1 items-center justify-center text-sm text-slate-500">
                  Chưa có bác sĩ nào phát sinh doanh thu trong kỳ.
                </div>
              )}
            </section>

            <section
              className="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white p-5 shadow-xs lg:col-span-6"
              aria-label="Xu hướng doanh thu theo thời gian"
            >
              <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-gray-800">
                <BarChart3 className="size-4 text-teal-700" />
                Xu hướng theo thời gian
              </h2>
              <div className="relative mt-4 min-h-72 flex-1 overflow-x-auto overflow-y-hidden">
                <div style={{ minWidth: Math.max(data.chartData.length * 28, 320) }} className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.chartData} margin={{ left: 8, right: 8, top: 8, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="#e5eaf1" strokeDasharray="4 3" />
                      <XAxis
                        dataKey="dateKey"
                        tickFormatter={formatDateKey}
                        minTickGap={16}
                        tick={{ fill: "#64748b", fontSize: 11 }}
                        tickLine={false}
                      />
                      <YAxis
                        width={64}
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: "#64748b", fontSize: 11 }}
                        tickFormatter={(v: number) =>
                          Math.abs(v) >= 1_000_000
                            ? `${(v / 1_000_000).toFixed(1)}tr`
                            : Math.abs(v) >= 1_000
                              ? `${Math.round(v / 1_000)}k`
                              : String(v)
                        }
                      />
                      <Tooltip
                        isAnimationActive={false}
                        labelFormatter={(v) => `Kỳ: ${formatDateKey(String(v))}`}
                        formatter={(value) => formatVND(Number(value ?? 0))}
                        contentStyle={{ borderRadius: 10, fontSize: 12 }}
                      />
                      <Bar
                        name="Hóa đơn"
                        dataKey="invoicedAmount"
                        fill="#0f766e"
                        maxBarSize={24}
                        radius={[3, 3, 0, 0]}
                        isAnimationActive={false}
                      />
                      <Bar
                        name="Thực thu"
                        dataKey="collectedAmount"
                        fill="#2563eb"
                        maxBarSize={24}
                        radius={[3, 3, 0, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                {!hasChartValues && (
                  <p className="pointer-events-none absolute inset-0 grid place-items-center text-center text-sm text-slate-500">
                    <span className="rounded bg-white/90 px-3 py-1">
                      Chưa có phát sinh doanh thu trong khoảng thời gian này.
                    </span>
                  </p>
                )}
              </div>
            </section>
          </div>

          {/* Doctors Table + Unattributed */}
          <section
            className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xs"
            aria-label="Chi tiết doanh thu theo bác sĩ"
          >
            <div className="border-b border-gray-100 px-5 py-4">
              <h2 className="text-base font-bold text-gray-900">Chi tiết theo từng bác sĩ</h2>
            </div>

            {data.doctors.length === 0 && !hasUnattributed ? (
              <p className="p-8 text-center text-sm text-slate-500">
                Chưa có dữ liệu điều trị hoặc thu tiền trong khoảng thời gian đã chọn.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b border-gray-100 bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Bác sĩ</th>
                      <th className="px-4 py-3">Chuyên khoa</th>
                      <th className="px-4 py-3 text-right">Ca hoàn thành</th>
                      <th className="px-4 py-3 text-right">Giá trị điều trị</th>
                      <th className="px-4 py-3 text-right">Hóa đơn</th>
                      <th className="px-4 py-3 text-right">Thực thu</th>
                      <th className="px-4 py-3 text-right">Hoàn tiền</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {data.doctors.map((doc) => (
                      <tr key={doc.doctorId} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-semibold text-slate-900">{doc.doctorName}</td>
                        <td className="px-4 py-3 text-slate-600">{doc.specialty || "—"}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{doc.treatmentCount}</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatVND(doc.completedTreatmentValue)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium tabular-nums">
                          {formatVND(doc.invoicedAmount)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-blue-700 tabular-nums">
                          {formatVND(doc.collectedAmount)}
                        </td>
                        <td className="px-4 py-3 text-right text-rose-600 tabular-nums">
                          {formatVND(doc.refundAmount)}
                        </td>
                      </tr>
                    ))}
                    {hasUnattributed && (
                      <tr className="bg-amber-50/50 font-medium text-amber-900">
                        <td className="px-5 py-3">Chưa phân bổ bác sĩ (Unattributed)</td>
                        <td className="px-4 py-3 text-xs text-amber-700">Dữ liệu chưa gắn bác sĩ</td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {data.summary.unattributedTreatmentCount}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatVND(data.summary.unattributedCompletedValue)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatVND(data.summary.unattributedInvoiced)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums">
                          {formatVND(data.summary.unattributedCollected)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {formatVND(data.summary.unattributedRefunded)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
