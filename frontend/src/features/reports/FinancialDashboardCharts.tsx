"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3, PieChart as PieChartIcon, TrendingDown, TrendingUp } from "lucide-react";
import { formatVND } from "@/lib/format";
import type {
  ExpenseCategoryBreakdownDto,
  FinancialChartDataPoint,
  FinancialDashboardDto,
} from "@/types/report";

const EXPENSE_COLORS = [
  "#0f766e",
  "#2563eb",
  "#d97706",
  "#7c3aed",
  "#db2777",
  "#059669",
  "#ea580c",
  "#4f46e5",
  "#64748b",
  "#dc2626",
];

const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  Supplies: "Vật tư nha khoa",
  Utilities: "Điện nước & Tiện ích",
  Rent: "Thuê mặt bằng",
  Salaries: "Lương & Thưởng",
  Marketing: "Marketing",
  Equipment: "Trang thiết bị",
  Maintenance: "Bảo trì & Sửa chữa",
  Insurance: "Bảo hiểm",
  ProfessionalFees: "Phí chuyên môn",
  Other: "Chi phí khác",
};

function formatDateKey(key: string): string {
  const parts = key.split("-");
  if (parts.length === 2) return `${parts[1]}/${parts[0]}`;
  if (parts.length === 3) return `${parts[2]}/${parts[1]}`;
  return key;
}

function ChangeBadge({
  value,
  invertColors = false,
}: {
  value: number | null;
  invertColors?: boolean;
}) {
  if (value === null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
        Kỳ trước: —
      </span>
    );
  }
  const isPositive = value > 0;
  const isNeutral = value === 0;
  const isGood = invertColors ? value < 0 : value > 0;

  if (isNeutral) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
        0% so với kỳ trước
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
        isGood ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
      }`}
    >
      {isPositive ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
      {isPositive ? "+" : ""}
      {value}% so với kỳ trước
    </span>
  );
}

export function FinancialDashboardKpis({ dashboard }: { dashboard: FinancialDashboardDto }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
      {/* 1. Invoiced Revenue */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Doanh thu hóa đơn
          </span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
            {dashboard.invoicesCount} HĐ
          </span>
        </div>
        <p className="mt-2 text-2xl font-black text-slate-900 tabular-nums">
          {formatVND(dashboard.invoicedRevenue)}
        </p>
        <p className="mt-1.5 text-[11px] text-slate-500">
          {dashboard.paidInFullCount} đã thu đủ · {dashboard.partiallyPaidCount} một phần ·{" "}
          {dashboard.unpaidCount} chưa thu
        </p>
      </div>

      {/* 2. Collected Revenue */}
      <div className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-blue-800">
            Thực thu trong kỳ
          </span>
          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[11px] font-semibold text-blue-800">
            {dashboard.totalTransactionsCount} GD
          </span>
        </div>
        <p className="mt-2 text-2xl font-black text-blue-700 tabular-nums">
          {formatVND(dashboard.collectedRevenue)}
        </p>
        <div className="mt-1.5">
          <ChangeBadge value={dashboard.collectedRevenueChangePercent} />
        </div>
      </div>

      {/* 3. Total Expenses */}
      <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-rose-800">
            Tổng chi phí
          </span>
          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800">
            {dashboard.activeExpensesCount} phiếu chi
          </span>
        </div>
        <p className="mt-2 text-2xl font-black text-rose-700 tabular-nums">
          {formatVND(dashboard.totalExpenses)}
        </p>
        <div className="mt-1.5">
          <ChangeBadge value={dashboard.totalExpensesChangePercent} invertColors />
        </div>
      </div>

      {/* 4. Net Cash Flow */}
      <div
        className={`rounded-2xl border p-4 shadow-xs ${
          dashboard.netCashFlow >= 0
            ? "border-emerald-200 bg-emerald-50/40"
            : "border-amber-200 bg-amber-50/40"
        }`}
      >
        <span
          className={`text-xs font-bold uppercase tracking-wider ${
            dashboard.netCashFlow >= 0 ? "text-emerald-800" : "text-amber-800"
          }`}
        >
          Dòng tiền ròng
        </span>
        <p
          className={`mt-2 text-2xl font-black tabular-nums ${
            dashboard.netCashFlow >= 0 ? "text-emerald-700" : "text-amber-700"
          }`}
        >
          {formatVND(dashboard.netCashFlow)}
        </p>
        <div className="mt-1.5">
          <ChangeBadge value={dashboard.netCashFlowChangePercent} />
        </div>
      </div>

      {/* 5. Outstanding Debt (Current Snapshot) */}
      <div className="rounded-2xl border border-orange-200 bg-orange-50/50 p-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-orange-800">
            Công nợ hiện tại
          </span>
          <span className="rounded bg-orange-200 px-1.5 py-0.5 text-[11px] font-bold text-orange-900">
            {dashboard.debtors.length} BN
          </span>
        </div>
        <p className="mt-2 text-2xl font-black text-orange-700 tabular-nums">
          {formatVND(dashboard.outstandingDebt)}
        </p>
        <p className="mt-1.5 text-[11px] text-orange-700">
          Tổng công nợ chưa thu (tất cả thời gian)
        </p>
      </div>
    </div>
  );
}

export function FinancialTrendChart({ data }: { data: FinancialChartDataPoint[] }) {
  const hasAnyValue = data.some(
    (d) => d.revenue !== 0 || d.expenses !== 0 || d.netCashFlow !== 0
  );

  return (
    <section
      className="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white p-5 shadow-xs"
      aria-label="Biểu đồ doanh thu, chi phí và dòng tiền ròng"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-gray-800">
          <BarChart3 className="size-4 text-teal-700" />
          Doanh thu – Chi phí – Dòng tiền ròng
        </h3>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="flex items-center gap-1.5">
            <i className="size-2.5 rounded-sm bg-[#2563eb]" /> Thực thu
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-2.5 rounded-sm bg-[#e11d48]" /> Chi phí
          </span>
          <span className="flex items-center gap-1.5">
            <i className="size-2.5 rounded-sm bg-[#10b981]" /> Dòng tiền ròng
          </span>
        </div>
      </div>

      <div className="relative mt-4 min-h-64 flex-1 overflow-x-auto overflow-y-hidden">
        <div style={{ minWidth: Math.max(data.length * 28, 320) }} className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ left: 8, right: 8, top: 8, bottom: 0 }} barGap={2}>
              <CartesianGrid vertical={false} stroke="#e5eaf1" strokeDasharray="4 3" />
              <XAxis
                dataKey="dateKey"
                tickFormatter={formatDateKey}
                minTickGap={16}
                tick={{ fill: "#64748b", fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: "#dce3eb" }}
              />
              <YAxis
                width={68}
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
                name="Thực thu"
                dataKey="revenue"
                fill="#2563eb"
                maxBarSize={28}
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                name="Chi phí"
                dataKey="expenses"
                fill="#e11d48"
                maxBarSize={28}
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
              <Bar
                name="Dòng tiền ròng"
                dataKey="netCashFlow"
                fill="#10b981"
                maxBarSize={28}
                radius={[3, 3, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {!hasAnyValue && (
          <p className="pointer-events-none absolute inset-0 grid place-items-center text-center text-sm text-slate-500">
            <span className="rounded bg-white/90 px-3 py-1">
              Chưa có dữ liệu thu chi trong khoảng thời gian này.
            </span>
          </p>
        )}
      </div>
    </section>
  );
}

export function ExpenseBreakdownChart({
  data,
  totalExpenses,
}: {
  data: ExpenseCategoryBreakdownDto[];
  totalExpenses: number;
}) {
  const slices = data.map((item, idx) => ({
    ...item,
    label: EXPENSE_CATEGORY_LABELS[item.category] ?? item.category,
    fill: EXPENSE_COLORS[idx % EXPENSE_COLORS.length],
  }));

  return (
    <section
      className="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white p-5 shadow-xs"
      aria-label="Cơ cấu chi phí theo danh mục"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-gray-800">
          <PieChartIcon className="size-4 text-teal-700" />
          Cơ cấu chi phí theo danh mục
        </h3>
        <span className="text-xs font-semibold text-slate-600 tabular-nums">
          {formatVND(totalExpenses)}
        </span>
      </div>

      {slices.length > 0 && totalExpenses > 0 ? (
        <div className="mt-4 grid flex-1 items-center gap-4 sm:grid-cols-[44%_1fr]">
          <div className="h-56 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="amount"
                  nameKey="label"
                  outerRadius="90%"
                  innerRadius="48%"
                  startAngle={90}
                  endAngle={-270}
                  strokeWidth={1.5}
                  isAnimationActive={false}
                >
                  {slices.map((entry) => (
                    <Cell key={entry.category} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip
                  isAnimationActive={false}
                  formatter={(v) => formatVND(Number(v ?? 0))}
                  contentStyle={{ borderRadius: 10, fontSize: 12 }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <ul className="min-w-0 space-y-2 text-xs">
            {slices.map((item) => (
              <li key={item.category} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <i
                    style={{ backgroundColor: item.fill }}
                    className="size-2.5 shrink-0 rounded-full"
                  />
                  <span className="truncate font-medium text-slate-700">{item.label}</span>
                </span>
                <span className="shrink-0 font-semibold text-slate-900 tabular-nums">
                  {formatVND(item.amount)} ({item.percentage}%)
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex min-h-56 flex-1 flex-col items-center justify-center text-center text-sm text-slate-500">
          Chưa có phiếu chi hoạt động trong khoảng thời gian này.
        </div>
      )}
    </section>
  );
}
