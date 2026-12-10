"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { analyticsService } from "@/services/analytics-service";
import type { ClinicalAnalytics } from "@/types/analytics";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { Activity, BarChart3, CheckCircle2, ClipboardList, Layers } from "lucide-react";

const STATUS_COLORS = ["#0F766E", "#2563EB", "#D97706", "#DC2626"];

export function ClinicalAnalyticsView() {
  const { user } = useAuth();
  const clinicId = user?.activeClinicId;

  if (!clinicId) {
    return <p className="text-sm text-slate-600">Chọn phòng khám ở thanh điều hướng để xem báo cáo phân tích.</p>;
  }

  return <ClinicAnalyticsDashboard key={clinicId} />;
}

function ClinicAnalyticsDashboard() {
  const [data, setData] = useState<ClinicalAnalytics | null>(null);
  const [loading, setLoading] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await analyticsService.getClinicalAnalytics({
        fromDate: fromDate ? new Date(fromDate).toISOString() : undefined,
        toDate: toDate ? new Date(`${toDate}T23:59:59`).toISOString() : undefined,
        topLimit: 10,
      });
      setData(res?.data ?? null);
    } catch (err) {
      console.error("Lỗi tải báo cáo phân tích lâm sàng:", err);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const statusChartData = data
    ? [
        { name: "Hoàn thành", value: data.completedPlans },
        { name: "Đang điều trị", value: data.inProgressPlans },
        { name: "Tạm dừng", value: data.pausedPlans },
        { name: "Đã hủy", value: data.cancelledPlans },
      ].filter((d) => d.value > 0)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:flex-row sm:items-center sm:justify-between shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-teal-600" />
            Báo Cáo Phân Tích Phác Đồ &amp; Dịch Vụ
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Thống kê tỷ lệ hoàn thành phác đồ điều trị và các dịch vụ được chỉ định nhiều nhất.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700"
            aria-label="Từ ngày"
          />
          <span className="text-xs text-slate-400">đến</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700"
            aria-label="Đến ngày"
          />
          {(fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setFromDate("");
                setToDate("");
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              Xóa lọc
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>TỔNG PHÁC ĐỒ</span>
            <ClipboardList className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{loading ? "..." : data?.totalPlans ?? 0}</p>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>PHÁC ĐỒ HOÀN THÀNH</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700">{loading ? "..." : data?.completedPlans ?? 0}</p>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>TỶ LỆ HOÀN THÀNH</span>
            <Activity className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-teal-700">
            {loading ? "..." : `${data?.completionRatePercent ?? 0}%`}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>TỔNG LƯỢT THỦ THUẬT</span>
            <Layers className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{loading ? "..." : data?.totalProcedures ?? 0}</p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            Phân Bố Trạng Thái Phác Đồ Điều Trị
          </h2>
          {statusChartData.length === 0 ? (
            <div className="flex h-72 items-center justify-center text-sm text-slate-400">
              Chưa có dữ liệu phác đồ trong khoảng thời gian này.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={95}
                    paddingAngle={3}
                  >
                    {statusChartData.map((_, idx) => (
                      <Cell key={idx} fill={STATUS_COLORS[idx % STATUS_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            Top Dịch Vụ / Thủ Thuật Được Chỉ Định Nhiều Nhất
          </h2>
          {!data || data.topProcedures.length === 0 ? (
            <div className="flex h-72 items-center justify-center text-sm text-slate-400">
              Chưa có dữ liệu thủ thuật trong khoảng thời gian này.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.topProcedures}
                  layout="vertical"
                  margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="procedureName"
                    width={140}
                    tick={{ fontSize: 12 }}
                  />
                  <Tooltip />
                  <Bar dataKey="count" name="Số lượt chỉ định" fill="#0F766E" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
