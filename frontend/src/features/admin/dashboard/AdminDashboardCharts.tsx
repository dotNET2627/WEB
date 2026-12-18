"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { AdminPanel } from "@/components/admin/admin-ui";
import { useAdminPreferences } from "@/lib/admin-preferences";
import { formatVND } from "@/lib/format";
import type {
  AdminAppointmentStatus,
  AdminBranchOverview,
  AdminOverviewTrendPoint
} from "@/services/admin-dashboard-service";
import {
  ADMIN_APPOINTMENT_STATUSES,
  ADMIN_CHART_COLORS,
  ADMIN_STATUS_LABELS,
  buildBranchShortNames,
  formatChartDate,
  formatChartDateFull,
  formatChartNumber,
  formatChartPercent,
  formatCompactVnd
} from "./admin-chart-theme";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const media = window.matchMedia(REDUCED_MOTION_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReducedMotion, getReducedMotion, () => false);
}

function useChartAnimation(): boolean {
  const { reduceMotion } = useAdminPreferences();
  const prefersReducedMotion = usePrefersReducedMotion();
  return !reduceMotion && !prefersReducedMotion;
}

const axisTick = { fill: ADMIN_CHART_COLORS.tick, fontSize: 11 };
const axisLine = { stroke: ADMIN_CHART_COLORS.grid };
const chartMargin = { left: 0, right: 8, top: 8, bottom: 0 };
const hoverCursorFill = "#EAF5F3";

type TooltipEntry = {
  name?: string | number;
  value?: number | string | ReadonlyArray<number | string>;
  color?: string;
  fill?: string;
  dataKey?: string | number;
  payload?: unknown;
};

type TooltipShellProps = {
  active?: boolean;
  payload?: ReadonlyArray<TooltipEntry>;
  label?: string | number;
};

type DonutSlice = {
  key: AdminAppointmentStatus;
  label: string;
  count: number;
  value: number;
  name: string;
  fill: string;
};

type BranchDatum = AdminBranchOverview & { shortName: string };

function seriesColor(entry: TooltipEntry): string {
  switch (entry.dataKey) {
    case "totalCollected":
      return ADMIN_CHART_COLORS.collected;
    case "outstandingAmount":
      return ADMIN_CHART_COLORS.outstanding;
    case "appointments":
      return ADMIN_CHART_COLORS.appointments;
    case "completedVisits":
      return ADMIN_CHART_COLORS.completed;
    default:
      return entry.color ?? entry.fill ?? ADMIN_CHART_COLORS.tick;
  }
}

function TooltipCard({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-36 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-[length:var(--text-xs)] text-[var(--color-text)]">
      {title && <p className="mb-1 font-semibold text-[var(--color-text)]">{title}</p>}
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function DonutTooltip({
  active,
  payload,
  total
}: {
  active?: boolean;
  payload?: ReadonlyArray<TooltipEntry>;
  total: number;
}) {
  if (!active || !payload?.length) return null;
  return (
    <TooltipCard>
      {payload.map((entry, index) => {
        const slice = entry.payload as DonutSlice | undefined;
        const value = Number(entry.value ?? slice?.count ?? 0);
        return (
          <p key={slice?.key ?? index} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[var(--color-text-muted)]">
              <i
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: slice?.fill ?? entry.color ?? ADMIN_CHART_COLORS.tick }}
                aria-hidden="true"
              />
              {slice?.label ?? String(entry.name ?? "")}
            </span>
            <span className="font-semibold tabular-nums text-[var(--color-text)]">
              {formatChartNumber(value)}
              <span className="ml-1 font-normal text-[var(--color-text-muted)]">
                ({formatChartPercent(total ? value / total : 0)})
              </span>
            </span>
          </p>
        );
      })}
    </TooltipCard>
  );
}

function CollectedTooltip({ active, payload, label }: TooltipShellProps) {
  if (!active || !payload?.length) return null;
  const value = Number(payload[0]?.value ?? 0);
  return (
    <TooltipCard title={`Ngày ${formatChartDateFull(String(label ?? ""))}`}>
      <p className="flex items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-[var(--color-text-muted)]">
          <i
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: ADMIN_CHART_COLORS.collected }}
            aria-hidden="true"
          />
          Thực thu
        </span>
        <span className="font-semibold tabular-nums text-[var(--color-text)]">{formatVND(value)}</span>
      </p>
    </TooltipCard>
  );
}

function AppointmentsTooltip({ active, payload, label }: TooltipShellProps) {
  if (!active || !payload?.length) return null;
  return (
    <TooltipCard title={`Ngày ${formatChartDateFull(String(label ?? ""))}`}>
      {payload.map((entry, index) => (
        <p key={String(entry.dataKey ?? entry.name ?? index)} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[var(--color-text-muted)]">
            <i
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: seriesColor(entry) }}
              aria-hidden="true"
            />
            {String(entry.name ?? "")}
          </span>
          <span className="font-semibold tabular-nums text-[var(--color-text)]">
            {formatChartNumber(Number(entry.value ?? 0))}
          </span>
        </p>
      ))}
    </TooltipCard>
  );
}

function BranchRevenueTooltip({ active, payload, label }: TooltipShellProps) {
  if (!active || !payload?.length) return null;
  const branch = payload[0]?.payload as BranchDatum | undefined;
  const title = branch
    ? `${branch.clinicName}${branch.isActive ? "" : " (ngừng hoạt động)"}`
    : String(label ?? "");
  return (
    <TooltipCard title={title}>
      {payload.map((entry, index) => (
        <p key={String(entry.dataKey ?? entry.name ?? index)} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[var(--color-text-muted)]">
            <i
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: seriesColor(entry) }}
              aria-hidden="true"
            />
            {String(entry.name ?? "")}
          </span>
          <span className="font-semibold tabular-nums text-[var(--color-text)]">
            {formatVND(Number(entry.value ?? 0))}
          </span>
        </p>
      ))}
    </TooltipCard>
  );
}

function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="mt-3 flex min-h-60 items-center justify-center rounded-[var(--radius)] border border-dashed border-[var(--color-border)] bg-[var(--color-surface-muted)] px-4 text-center text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
      {children}
    </div>
  );
}

function TableDetails({
  caption,
  head,
  children,
  foot
}: {
  caption: string;
  head: ReactNode;
  children: ReactNode;
  foot?: ReactNode;
}) {
  return (
    <details className="mt-3 text-[length:var(--text-xs)]">
      <summary className="w-fit cursor-pointer select-none font-medium text-[var(--color-primary)] hover:underline">
        Xem bảng số liệu
      </summary>
      <div className="mt-2 overflow-x-auto rounded-[var(--radius)] border border-[var(--color-border)]">
        <table className="w-full min-w-[280px] border-collapse text-left">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-[var(--color-surface-muted)] text-[var(--color-text-muted)]">
            <tr>{head}</tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">{children}</tbody>
          {foot && (
            <tfoot className="border-t border-[var(--color-border)] bg-[var(--color-surface-muted)] font-semibold">
              {foot}
            </tfoot>
          )}
        </table>
      </div>
    </details>
  );
}

const thClass = "px-3 py-2 font-medium";
const thRowClass = "px-3 py-2 font-normal text-[var(--color-text)]";
const tdNumClass = "px-3 py-2 text-right tabular-nums";
const tdNumMutedClass = "px-3 py-2 text-right tabular-nums text-[var(--color-text-muted)]";
const tdEmptyClass = "px-3 py-2 text-center text-[var(--color-text-muted)]";

export function AppointmentStatusDonut({ branches }: { branches: AdminBranchOverview[] }) {
  const animate = useChartAnimation();
  const rows = ADMIN_APPOINTMENT_STATUSES.map((status) => ({
    key: status,
    label: ADMIN_STATUS_LABELS[status],
    count: branches.reduce((sum, branch) => sum + (branch.appointments[status] ?? 0), 0),
    fill: ADMIN_CHART_COLORS[status]
  }));
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const completed = rows.find((row) => row.key === "Completed")?.count ?? 0;
  const completedPercent = formatChartPercent(total ? completed / total : 0);
  const slices: DonutSlice[] = rows
    .filter((row) => row.count > 0)
    .map((row) => ({ ...row, value: row.count, name: row.label }));

  return (
    <section aria-label="Phân bố trạng thái lịch hẹn" className="min-w-0">
      <AdminPanel
        title="Phân bố trạng thái lịch hẹn"
        description="Tổng hợp lịch hẹn theo 7 trạng thái của các chi nhánh đang chọn trong kỳ."
        className="h-full"
      >
        {total > 0 ? (
          <div className="relative mx-auto h-60 w-full max-w-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={64}
                  outerRadius={92}
                  paddingAngle={slices.length > 1 ? 1 : 0}
                  stroke="none"
                  isAnimationActive={animate}
                >
                  {slices.map((slice) => (
                    <Cell key={slice.key} fill={slice.fill} />
                  ))}
                </Pie>
                <Tooltip content={<DonutTooltip total={total} />} isAnimationActive={false} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <p className="text-2xl font-semibold leading-none tabular-nums text-[var(--color-text)]">
                {formatChartNumber(total)}
              </p>
              <p className="mt-1 text-[length:var(--text-xs)] text-[var(--color-text-muted)]">lịch hẹn</p>
              <p className="mt-0.5 text-[length:var(--text-xs)] font-medium tabular-nums text-[var(--color-primary)]">
                {completedPercent} hoàn thành
              </p>
            </div>
          </div>
        ) : (
          <EmptyState>Chưa có lịch hẹn trong kỳ.</EmptyState>
        )}

        <ul
          className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[length:var(--text-xs)]"
          aria-label="Chú giải trạng thái lịch hẹn"
        >
          {rows.map((row) => (
            <li key={row.key} className="flex min-w-0 items-start gap-2">
              <i
                className={`mt-1 size-2.5 shrink-0 rounded-full ${row.count === 0 ? "opacity-40" : ""}`}
                style={{ backgroundColor: row.fill }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[var(--color-text-muted)]">{row.label}</span>
                <span className="block font-semibold tabular-nums text-[var(--color-text)]">
                  {formatChartNumber(row.count)}{" "}
                  <span className="font-normal text-[var(--color-text-muted)]">
                    ({formatChartPercent(total ? row.count / total : 0)})
                  </span>
                </span>
              </span>
            </li>
          ))}
        </ul>

        <TableDetails
          caption="Bảng số liệu phân bố trạng thái lịch hẹn"
          head={
            <>
              <th scope="col" className={thClass}>Trạng thái</th>
              <th scope="col" className={`${thClass} text-right`}>Số lượng</th>
              <th scope="col" className={`${thClass} text-right`}>Tỷ lệ</th>
            </>
          }
          foot={
            <tr>
              <th scope="row" className="px-3 py-2 font-semibold">Tổng</th>
              <td className={tdNumClass}>{formatChartNumber(total)}</td>
              <td className={tdNumClass}>{total ? formatChartPercent(1) : "—"}</td>
            </tr>
          }
        >
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className={thRowClass}>{row.label}</th>
              <td className={tdNumClass}>{formatChartNumber(row.count)}</td>
              <td className={tdNumMutedClass}>
                {formatChartPercent(total ? row.count / total : 0)}
              </td>
            </tr>
          ))}
        </TableDetails>
      </AdminPanel>
    </section>
  );
}

export function CollectedAreaChart({ trend }: { trend: AdminOverviewTrendPoint[] }) {
  const animate = useChartAnimation();
  const total = trend.reduce((sum, point) => sum + point.totalCollected, 0);
  const peak = trend.reduce<AdminOverviewTrendPoint | null>(
    (best, point) => (point.totalCollected > (best?.totalCollected ?? 0) ? point : best),
    null
  );
  const isEmpty = total <= 0;
  const singlePoint = trend.length === 1;

  return (
    <section aria-label="Diễn biến thực thu theo ngày" className="min-w-0">
      <AdminPanel
        title="Diễn biến thực thu theo ngày"
        description="Số tiền đã thu theo ngày trong kỳ."
        className="h-full"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
            Tổng thực thu trong kỳ:{" "}
            <strong className="text-[length:var(--text-lg)] font-semibold tabular-nums text-[var(--color-text)]">
              {formatVND(total)}
            </strong>
          </p>
          {peak && peak.totalCollected > 0 && (
            <p className="text-[length:var(--text-xs)] text-[var(--color-text-muted)]">
              Ngày cao nhất:{" "}
              <span className="font-semibold tabular-nums text-[var(--color-text)]">
                {formatChartDateFull(peak.dateKey)}
              </span>{" "}
              ({formatVND(peak.totalCollected)})
            </p>
          )}
        </div>

        {isEmpty ? (
          <EmptyState>Chưa có khoản thu trong kỳ.</EmptyState>
        ) : (
          <div className="mt-3 h-60 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              {singlePoint ? (
                <BarChart data={trend} margin={chartMargin}>
                  <CartesianGrid vertical={false} stroke={ADMIN_CHART_COLORS.grid} strokeDasharray="4 3" />
                  <XAxis
                    dataKey="dateKey"
                    tickFormatter={formatChartDate}
                    tick={axisTick}
                    tickLine={false}
                    axisLine={axisLine}
                  />
                  <YAxis
                    width={56}
                    axisLine={false}
                    tickLine={false}
                    tick={axisTick}
                    tickFormatter={formatCompactVnd}
                  />
                  <Tooltip
                    content={<CollectedTooltip />}
                    cursor={{ fill: hoverCursorFill }}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="totalCollected"
                    name="Thực thu"
                    fill={ADMIN_CHART_COLORS.collected}
                    maxBarSize={56}
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={animate}
                  />
                </BarChart>
              ) : (
                <AreaChart data={trend} margin={chartMargin}>
                  <CartesianGrid vertical={false} stroke={ADMIN_CHART_COLORS.grid} strokeDasharray="4 3" />
                  <XAxis
                    dataKey="dateKey"
                    tickFormatter={formatChartDate}
                    minTickGap={16}
                    tick={axisTick}
                    tickLine={false}
                    axisLine={axisLine}
                  />
                  <YAxis
                    width={56}
                    axisLine={false}
                    tickLine={false}
                    tick={axisTick}
                    tickFormatter={formatCompactVnd}
                  />
                  <Tooltip
                    content={<CollectedTooltip />}
                    cursor={{ stroke: ADMIN_CHART_COLORS.grid, strokeWidth: 1 }}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="totalCollected"
                    name="Thực thu"
                    stroke={ADMIN_CHART_COLORS.collected}
                    strokeWidth={2}
                    fill={ADMIN_CHART_COLORS.collected}
                    fillOpacity={0.14}
                    dot={false}
                    activeDot={{ r: 4 }}
                    isAnimationActive={animate}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        )}

        <TableDetails
          caption="Bảng số liệu diễn biến thực thu theo ngày"
          head={
            <>
              <th scope="col" className={thClass}>Ngày</th>
              <th scope="col" className={`${thClass} text-right`}>Thực thu</th>
            </>
          }
          foot={
            <tr>
              <th scope="row" className="px-3 py-2 font-semibold">Tổng</th>
              <td className={tdNumClass}>{formatVND(total)}</td>
            </tr>
          }
        >
          {trend.length === 0 ? (
            <tr>
              <td colSpan={2} className={tdEmptyClass}>Chưa có khoản thu trong kỳ.</td>
            </tr>
          ) : (
            trend.map((point) => (
              <tr key={point.dateKey}>
                <th scope="row" className={thRowClass}>{formatChartDateFull(point.dateKey)}</th>
                <td className={tdNumClass}>{formatVND(point.totalCollected)}</td>
              </tr>
            ))
          )}
        </TableDetails>
      </AdminPanel>
    </section>
  );
}

export function AppointmentsLineChart({ trend }: { trend: AdminOverviewTrendPoint[] }) {
  const animate = useChartAnimation();
  const totalAppointments = trend.reduce((sum, point) => sum + point.appointments, 0);
  const totalCompleted = trend.reduce((sum, point) => sum + point.completedVisits, 0);
  const isEmpty = totalAppointments === 0 && totalCompleted === 0;
  const singlePoint = trend.length === 1;

  return (
    <section aria-label="Xu hướng lịch hẹn và hoàn thành" className="min-w-0">
      <AdminPanel
        title="Xu hướng lịch hẹn & hoàn thành"
        description="So sánh số lịch hẹn và số ca hoàn thành theo ngày."
        className="h-full"
      >
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
          <li className="flex items-center gap-2">
            <i
              className="size-2.5 rounded-full"
              style={{ backgroundColor: ADMIN_CHART_COLORS.appointments }}
              aria-hidden="true"
            />
            Lịch hẹn{" "}
            <strong className="font-semibold tabular-nums text-[var(--color-text)]">
              {formatChartNumber(totalAppointments)}
            </strong>
          </li>
          <li className="flex items-center gap-2">
            <i
              className="size-2.5 rounded-full"
              style={{ backgroundColor: ADMIN_CHART_COLORS.completed }}
              aria-hidden="true"
            />
            Hoàn thành{" "}
            <strong className="font-semibold tabular-nums text-[var(--color-text)]">
              {formatChartNumber(totalCompleted)}
            </strong>
          </li>
        </ul>

        {isEmpty ? (
          <EmptyState>Chưa có lịch hẹn trong kỳ.</EmptyState>
        ) : (
          <div className="mt-3 h-60 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              {singlePoint ? (
                <BarChart data={trend} margin={chartMargin} barGap={4}>
                  <CartesianGrid vertical={false} stroke={ADMIN_CHART_COLORS.grid} strokeDasharray="4 3" />
                  <XAxis
                    dataKey="dateKey"
                    tickFormatter={formatChartDate}
                    tick={axisTick}
                    tickLine={false}
                    axisLine={axisLine}
                  />
                  <YAxis
                    allowDecimals={false}
                    width={36}
                    axisLine={false}
                    tickLine={false}
                    tick={axisTick}
                    domain={[0, (max: number) => Math.max(1, max)]}
                  />
                  <Tooltip
                    content={<AppointmentsTooltip />}
                    cursor={{ fill: hoverCursorFill }}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="appointments"
                    name="Lịch hẹn"
                    fill={ADMIN_CHART_COLORS.appointments}
                    maxBarSize={48}
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={animate}
                  />
                  <Bar
                    dataKey="completedVisits"
                    name="Hoàn thành"
                    fill={ADMIN_CHART_COLORS.completed}
                    maxBarSize={48}
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={animate}
                  />
                </BarChart>
              ) : (
                <LineChart data={trend} margin={chartMargin}>
                  <CartesianGrid vertical={false} stroke={ADMIN_CHART_COLORS.grid} strokeDasharray="4 3" />
                  <XAxis
                    dataKey="dateKey"
                    tickFormatter={formatChartDate}
                    minTickGap={16}
                    tick={axisTick}
                    tickLine={false}
                    axisLine={axisLine}
                  />
                  <YAxis
                    allowDecimals={false}
                    width={36}
                    axisLine={false}
                    tickLine={false}
                    tick={axisTick}
                    domain={[0, (max: number) => Math.max(1, max)]}
                  />
                  <Tooltip
                    content={<AppointmentsTooltip />}
                    cursor={{ stroke: ADMIN_CHART_COLORS.grid, strokeWidth: 1 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="appointments"
                    name="Lịch hẹn"
                    stroke={ADMIN_CHART_COLORS.appointments}
                    strokeWidth={2}
                    dot={trend.length <= 14}
                    activeDot={{ r: 4 }}
                    isAnimationActive={animate}
                  />
                  <Line
                    type="monotone"
                    dataKey="completedVisits"
                    name="Hoàn thành"
                    stroke={ADMIN_CHART_COLORS.completed}
                    strokeWidth={2}
                    dot={trend.length <= 14}
                    activeDot={{ r: 4 }}
                    isAnimationActive={animate}
                  />
                </LineChart>
              )}
            </ResponsiveContainer>
          </div>
        )}

        <TableDetails
          caption="Bảng số liệu xu hướng lịch hẹn và hoàn thành"
          head={
            <>
              <th scope="col" className={thClass}>Ngày</th>
              <th scope="col" className={`${thClass} text-right`}>Lịch hẹn</th>
              <th scope="col" className={`${thClass} text-right`}>Hoàn thành</th>
            </>
          }
          foot={
            <tr>
              <th scope="row" className="px-3 py-2 font-semibold">Tổng</th>
              <td className={tdNumClass}>{formatChartNumber(totalAppointments)}</td>
              <td className={tdNumClass}>{formatChartNumber(totalCompleted)}</td>
            </tr>
          }
        >
          {trend.length === 0 ? (
            <tr>
              <td colSpan={3} className={tdEmptyClass}>Chưa có lịch hẹn trong kỳ.</td>
            </tr>
          ) : (
            trend.map((point) => (
              <tr key={point.dateKey}>
                <th scope="row" className={thRowClass}>{formatChartDateFull(point.dateKey)}</th>
                <td className={tdNumClass}>{formatChartNumber(point.appointments)}</td>
                <td className={tdNumClass}>{formatChartNumber(point.completedVisits)}</td>
              </tr>
            ))
          )}
        </TableDetails>
      </AdminPanel>
    </section>
  );
}

export function BranchRevenueColumnChart({ branches }: { branches: AdminBranchOverview[] }) {
  const animate = useChartAnimation();
  const totalCollected = branches.reduce((sum, branch) => sum + branch.totalCollected, 0);
  const totalOutstanding = branches.reduce((sum, branch) => sum + branch.outstandingAmount, 0);
  const branchShortNames = buildBranchShortNames(branches.map((branch) => branch.clinicName));
  const data: BranchDatum[] = branches.map((branch, index) => ({
    ...branch,
    shortName: branchShortNames[index] ?? branch.clinicName
  }));
  const isEmpty = branches.length === 0;

  return (
    <section aria-label="Thực thu và công nợ theo chi nhánh" className="min-w-0">
      <AdminPanel
        title="Thực thu vs công nợ theo chi nhánh"
        description="So sánh số đã thu trong kỳ và công nợ hiện tại của từng chi nhánh."
        className="h-full"
      >
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
          <li className="flex items-center gap-2">
            <i
              className="size-2.5 rounded-full"
              style={{ backgroundColor: ADMIN_CHART_COLORS.collected }}
              aria-hidden="true"
            />
            Thực thu{" "}
            <strong className="font-semibold tabular-nums text-[var(--color-text)]">
              {formatVND(totalCollected)}
            </strong>
          </li>
          <li className="flex items-center gap-2">
            <i
              className="size-2.5 rounded-full"
              style={{ backgroundColor: ADMIN_CHART_COLORS.outstanding }}
              aria-hidden="true"
            />
            Công nợ{" "}
            <strong className="font-semibold tabular-nums text-[var(--color-text)]">
              {formatVND(totalOutstanding)}
            </strong>
          </li>
        </ul>

        {isEmpty ? (
          <EmptyState>Chưa có dữ liệu chi nhánh trong kỳ.</EmptyState>
        ) : (
          <div className="mt-3 overflow-x-auto overflow-y-hidden">
            <div style={{ minWidth: Math.max(320, branches.length * 110) }} className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} margin={chartMargin} barGap={4} barCategoryGap="22%">
                  <CartesianGrid vertical={false} stroke={ADMIN_CHART_COLORS.grid} strokeDasharray="4 3" />
                  <XAxis
                    dataKey="shortName"
                    interval={0}
                    tick={axisTick}
                    tickLine={false}
                    axisLine={axisLine}
                  />
                  <YAxis
                    width={56}
                    axisLine={false}
                    tickLine={false}
                    tick={axisTick}
                    tickFormatter={formatCompactVnd}
                  />
                  <Tooltip
                    content={<BranchRevenueTooltip />}
                    cursor={{ fill: hoverCursorFill }}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="totalCollected"
                    name="Thực thu"
                    fill={ADMIN_CHART_COLORS.collected}
                    maxBarSize={40}
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={animate}
                  />
                  <Bar
                    dataKey="outstandingAmount"
                    name="Công nợ"
                    fill={ADMIN_CHART_COLORS.outstanding}
                    maxBarSize={40}
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={animate}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        <TableDetails
          caption="Bảng số liệu thực thu và công nợ theo chi nhánh"
          head={
            <>
              <th scope="col" className={thClass}>Chi nhánh</th>
              <th scope="col" className={`${thClass} text-right`}>Thực thu</th>
              <th scope="col" className={`${thClass} text-right`}>Công nợ</th>
            </>
          }
          foot={
            <tr>
              <th scope="row" className="px-3 py-2 font-semibold">Tổng</th>
              <td className={tdNumClass}>{formatVND(totalCollected)}</td>
              <td className={tdNumClass}>{formatVND(totalOutstanding)}</td>
            </tr>
          }
        >
          {branches.length === 0 ? (
            <tr>
              <td colSpan={3} className={tdEmptyClass}>Chưa có dữ liệu chi nhánh trong kỳ.</td>
            </tr>
          ) : (
            branches.map((branch) => (
              <tr key={branch.clinicId}>
                <th scope="row" className={thRowClass}>
                  {branch.clinicName}
                  {!branch.isActive && (
                    <span className="ml-1 text-[var(--color-text-muted)]">(ngừng hoạt động)</span>
                  )}
                </th>
                <td className={tdNumClass}>{formatVND(branch.totalCollected)}</td>
                <td className={tdNumClass}>{formatVND(branch.outstandingAmount)}</td>
              </tr>
            ))
          )}
        </TableDetails>
      </AdminPanel>
    </section>
  );
}
