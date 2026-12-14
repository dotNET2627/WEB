import { useState } from "react";
import { BarChart3, ChartPie, ArrowUpRight, Stethoscope } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, useActiveTooltipCoordinate, useChartWidth } from "recharts";
import { Drawer } from "@/components/ui/drawer";
import type { DashboardActivity, DashboardProcedure, DashboardUnit } from "@/types/report";

const colors = ["#5584ed", "#39bc97", "#536883", "#f6ba43", "#8769e9", "#51c1e9", "#a45bb6", "#fb9454", "#14868c", "#ed7eac", "#94a3b8"];
const number = new Intl.NumberFormat("vi-VN");
const percent = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });
const card = "flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-4 sm:p-5";
const heading = "flex items-center gap-2 text-base font-semibold text-slate-900";

function label(iso: string, unit: DashboardUnit, full = false) {
  const [year, month, day] = iso.split("-");
  if (unit === "year") return year;
  if (unit === "month") return month + "/" + year;
  return day + "/" + month + (full ? "/" + year : "");
}

function ActivityTooltip({ unit }: { unit: DashboardUnit }) {
  // Snap to the group centre. Recharts otherwise follows the pointer vertically
  // and flips the tooltip to the other side when it approaches a chart edge.
  const coordinate = useActiveTooltipCoordinate();
  const width = useChartWidth() ?? 0;
  const boxWidth = 156;
  const x = Math.max(0, Math.min((coordinate?.x ?? 0) - boxWidth / 2, width - boxWidth));
  return (
    <Tooltip position={{ x, y: 8 }} isAnimationActive={false}
      labelFormatter={v => label(String(v), unit, true)}
      cursor={{ fill: "#f1f5f9", stroke: "none" }}
      contentStyle={{ width: boxWidth, borderRadius: 10, fontSize: 13 }} />
  );
}

export function ActivityChart({ data, unit }: { data: DashboardActivity[]; unit: DashboardUnit }) {
  const patients = data.reduce((sum, row) => sum + row.newPatients, 0);
  const treatments = data.reduce((sum, row) => sum + row.treatments, 0);
  const showYear = data[0]?.date.slice(0, 4) !== data.at(-1)?.date.slice(0, 4);
  return (
    <section className={card} aria-label="Hồ sơ mới và lượt điều trị">
      <h2 className={heading}><BarChart3 className="size-5 text-teal-700" />Hồ sơ mới và lượt điều trị</h2>
      <div className="my-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
        <span className="flex items-center gap-2"><i className="size-2.5 rounded-sm bg-[#5584ed]" />Hồ sơ mới <b className="text-slate-900">{number.format(patients)}</b></span>
        <span className="flex items-center gap-2"><i className="size-2.5 rounded-sm bg-[#39bc97]" />Lượt điều trị <b className="text-slate-900">{number.format(treatments)}</b></span>
      </div>
      <div className="relative min-h-56 flex-1 overflow-x-auto overflow-y-hidden">
        <div style={{ minWidth: data.length * 12 }} className="h-full min-h-56">
          <ResponsiveContainer width="100%" height="100%" minHeight={224}>
            <BarChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }} barGap={2} barCategoryGap="16%">
              <CartesianGrid vertical={false} stroke="#e5eaf1" strokeDasharray="4 3" />
              <XAxis dataKey="date" tickFormatter={v => label(v, unit, showYear)} minTickGap={18}
                tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "#dce3eb" }} />
              <YAxis allowDecimals={false} width={36} axisLine={false} tickLine={false} tick={{ fill: "#64748b", fontSize: 11 }}
                domain={[0, (max: number) => Math.max(1, max)]} />
              <ActivityTooltip unit={unit} />
              <Bar name="Hồ sơ mới" dataKey="newPatients" fill={colors[0]} maxBarSize={48} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Bar name="Lượt điều trị" dataKey="treatments" fill={colors[1]} maxBarSize={48} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {!patients && !treatments && (
          <p className="pointer-events-none absolute inset-0 grid place-items-center text-center text-sm text-slate-500">
            <span className="bg-white px-2">Chưa có hồ sơ mới hoặc lượt điều trị trong kỳ.</span>
          </p>
        )}
      </div>
    </section>
  );
}

export function ProceduresChart({ data }: { data: DashboardProcedure[] }) {
  const [open, setOpen] = useState(false);
  const total = data.reduce((sum, row) => sum + row.count, 0);
  const top = data.slice(0, 10);
  if (data.length > 10) top.push({ name: "Thủ thuật khác", count: data.slice(10).reduce((sum, row) => sum + row.count, 0) });
  const slices = top.map((item, i) => ({ ...item, fill: colors[i] }));
  return (
    <section className={card} aria-label="Thủ thuật điều trị">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={heading}><ChartPie className="size-5 text-teal-700" />Top 10 thủ thuật điều trị</h2>
        {!!total && <button type="button" className="inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-teal-700 hover:underline"
          onClick={() => setOpen(true)}>Xem chi tiết <ArrowUpRight className="size-4" /></button>}
      </div>
      <p className="mt-2 text-sm text-slate-500">{number.format(total)} lượt thực hiện · {number.format(data.length)} thủ thuật</p>
      {total ? (
        <div className="mt-3 grid flex-1 items-center gap-4 sm:grid-cols-[46%_1fr]">
          <div className="h-56 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={slices} dataKey="count" nameKey="name" outerRadius="95%" startAngle={90} endAngle={-270}
                  strokeWidth={1.5} isAnimationActive={false} />
                <Tooltip isAnimationActive={false} formatter={v => number.format(Number(v)) + " lượt"} contentStyle={{ fontSize: 13, borderRadius: 10, maxWidth: 230, whiteSpace: "normal" }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="min-w-0 space-y-1 pr-1 text-sm leading-[18px]">
            {slices.map(({ name, count, fill }, i) => (
              <li key={i} className="flex items-center gap-2">
                <i style={{ backgroundColor: fill }} className="size-2.5 shrink-0 rounded-full" />
                <span title={name} className="flex-1 truncate text-slate-700">{name}</span>
                <span className="font-semibold tabular-nums text-slate-900">{percent.format(count / total)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex min-h-56 flex-1 flex-col items-center justify-center gap-4 text-center text-sm text-slate-500">
          <div className="grid size-32 place-items-center rounded-full border-[18px] border-slate-100">
            <Stethoscope className="size-8 text-slate-400" />
          </div>
          Chưa có thủ thuật hoàn thành trong kỳ.
        </div>
      )}
      <Drawer isOpen={open} onClose={() => setOpen(false)} title="Thống kê thủ thuật điều trị"
        description="Số lượt và tỷ lệ trên tổng số thủ thuật đã hoàn thành trong kỳ.">
        <table className="w-full text-left text-sm">
          <thead><tr><th className="py-3">Thủ thuật</th><th className="text-right">Lượt</th><th className="text-right">Tỷ lệ</th></tr></thead>
          <tbody>{data.map(({ name, count }) => (
            <tr key={name} className="border-t border-slate-200">
              <td className="py-3 pr-3">{name}</td><td className="text-right">{number.format(count)}</td>
              <td className="pl-4 text-right">{percent.format(count / total)}</td>
            </tr>
          ))}</tbody>
        </table>
      </Drawer>
    </section>
  );
}
