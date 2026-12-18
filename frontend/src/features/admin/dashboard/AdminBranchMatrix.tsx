"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { AdminPanel } from "@/components/admin/admin-ui";
import { StatusTag } from "@/components/ui/status-tag";
import { formatVND } from "@/lib/format";
import type {
  AdminBranchOverview,
  AdminOverviewTotals
} from "@/services/admin-dashboard-service";
import {
  ADMIN_APPOINTMENT_STATUSES,
  ADMIN_STATUS_LABELS,
  formatChartNumber,
  formatChartPercent
} from "./admin-chart-theme";

type MatrixTab = "status" | "metrics";

const TABS: ReadonlyArray<{ id: MatrixTab; label: string }> = [
  { id: "status", label: "Lịch hẹn theo trạng thái" },
  { id: "metrics", label: "Tài chính & kho" }
];

function ratioText(numerator: number, denominator: number): string {
  return denominator > 0 ? formatChartPercent(numerator / denominator) : "—";
}

/** Nền tint nhạt theo cột (tối đa ~20% primary pha surface) để chữ luôn đạt tương phản AA. */
function heatTint(value: number, max: number): CSSProperties | undefined {
  if (value <= 0 || max <= 0) return undefined;
  const intensity = Math.max(4, Math.round((value / max) * 20));
  return {
    backgroundColor: `color-mix(in srgb, var(--color-primary) ${intensity}%, var(--color-surface))`
  };
}

const tableClass = "w-full border-separate border-spacing-0 text-left";
const thClass =
  "sticky top-0 z-10 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-[length:var(--text-xs)] font-semibold text-[var(--color-text-muted)]";
const thCornerClass = `sticky left-0 top-0 z-20 min-w-[180px] max-w-[240px] border-b border-r border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-left text-[length:var(--text-xs)] font-semibold text-[var(--color-text-muted)]`;
const rowHeadClass =
  "sticky left-0 z-10 min-w-[180px] max-w-[240px] border-b border-r border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-left align-top text-[length:var(--text-table)] font-medium text-[var(--color-text)]";
const numCellClass =
  "border-b border-[var(--color-border)] px-3 py-2 text-right align-top whitespace-nowrap tabular-nums text-[length:var(--text-table)] text-[var(--color-text)]";
const emptyCellClass =
  "border-b border-[var(--color-border)] px-3 py-6 text-center text-[length:var(--text-sm)] text-[var(--color-text-muted)]";
const footHeadClass =
  "sticky left-0 z-10 whitespace-nowrap border-t border-r border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3 py-2 text-left text-[length:var(--text-table)] font-semibold text-[var(--color-text)]";
const footCellClass =
  "whitespace-nowrap border-t border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3 py-2 text-right align-top font-semibold tabular-nums text-[length:var(--text-table)] text-[var(--color-text)]";

function BranchHeaderCell({ branch }: { branch: AdminBranchOverview }) {
  return (
    <th scope="row" className={rowHeadClass}>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="break-words">{branch.clinicName}</span>
        {!branch.isActive && (
          <StatusTag variant="neutral" className="shrink-0 whitespace-nowrap">
            Ngừng hoạt động
          </StatusTag>
        )}
      </span>
    </th>
  );
}

function CountWithPercent({ count, percent }: { count: number; percent: string }) {
  return (
    <>
      <span className="block font-medium">{formatChartNumber(count)}</span>
      <span className="block text-[length:var(--text-xs)] font-normal text-[var(--color-text-muted)]">
        {percent}
      </span>
    </>
  );
}

function StatusMatrix({
  branches
}: {
  branches: AdminBranchOverview[];
}) {
  const columnTotals = ADMIN_APPOINTMENT_STATUSES.map((status) =>
    branches.reduce((sum, branch) => sum + (branch.appointments[status] ?? 0), 0)
  );
  const columnMax = ADMIN_APPOINTMENT_STATUSES.map((status) =>
    branches.reduce((max, branch) => Math.max(max, branch.appointments[status] ?? 0), 0)
  );
  const grandTotal = columnTotals.reduce((sum, value) => sum + value, 0);

  return (
    <>
      <div
        role="region"
        aria-label="Bảng lịch hẹn theo trạng thái"
        tabIndex={0}
        className="max-h-[70vh] overflow-auto rounded-[var(--radius)] border border-[var(--color-border)]"
      >
        <table className={`${tableClass} min-w-[900px]`}>
          <caption className="sr-only">
            Bảng lịch hẹn theo trạng thái của từng chi nhánh: số lượng và tỷ lệ phần trăm theo
            hàng, kèm tổng chuỗi.
          </caption>
          <thead>
            <tr>
              <th scope="col" className={thCornerClass}>
                Chi nhánh
              </th>
              {ADMIN_APPOINTMENT_STATUSES.map((status) => (
                <th key={status} scope="col" className={`${thClass} text-right`}>
                  {ADMIN_STATUS_LABELS[status]}
                </th>
              ))}
              <th scope="col" className={`${thClass} text-right`}>
                Tổng
              </th>
            </tr>
          </thead>
          <tbody>
            {branches.length === 0 ? (
              <tr>
                <td colSpan={9} className={emptyCellClass}>
                  Chưa có dữ liệu chi nhánh.
                </td>
              </tr>
            ) : (
              branches.map((branch) => (
                <tr key={branch.clinicId}>
                  <BranchHeaderCell branch={branch} />
                  {ADMIN_APPOINTMENT_STATUSES.map((status, index) => {
                    const count = branch.appointments[status] ?? 0;
                    return (
                      <td
                        key={status}
                        style={heatTint(count, columnMax[index] ?? 0)}
                        className={numCellClass}
                      >
                        <CountWithPercent
                          count={count}
                          percent={ratioText(count, branch.totalAppointments)}
                        />
                      </td>
                    );
                  })}
                  <td className={numCellClass}>
                    <CountWithPercent
                      count={branch.totalAppointments}
                      percent={ratioText(branch.totalAppointments, branch.totalAppointments)}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className={footHeadClass}>
                Tổng chuỗi
              </th>
              {ADMIN_APPOINTMENT_STATUSES.map((status, index) => {
                const value = columnTotals[index] ?? 0;
                return (
                  <td key={status} className={footCellClass}>
                    <CountWithPercent
                      count={value}
                      percent={ratioText(value, grandTotal)}
                    />
                  </td>
                );
              })}
              <td className={footCellClass}>
                <CountWithPercent
                  count={grandTotal}
                  percent={ratioText(grandTotal, grandTotal)}
                />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-[length:var(--text-xs)] text-[var(--color-text-muted)] md:hidden">
        Vuốt ngang để xem thêm cột
      </p>
    </>
  );
}

function MetricsMatrix({
  branches,
  totals
}: {
  branches: AdminBranchOverview[];
  totals: AdminOverviewTotals;
}) {
  return (
    <>
      <div
        role="region"
        aria-label="Bảng tài chính và kho theo chi nhánh"
        tabIndex={0}
        className="max-h-[70vh] overflow-auto rounded-[var(--radius)] border border-[var(--color-border)]"
      >
        <table className={`${tableClass} min-w-[720px]`}>
          <caption className="sr-only">
            Bảng tài chính và kho của từng chi nhánh: thực thu, công nợ, tỷ lệ hoàn thành, tỷ lệ
            hủy vắng, tồn thấp và lô cận hạn, kèm tổng chuỗi.
          </caption>
          <thead>
            <tr>
              <th scope="col" className={thCornerClass}>
                Chi nhánh
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Thực thu
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Công nợ
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Tỷ lệ hoàn thành
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Tỷ lệ hủy/vắng
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Tồn thấp
              </th>
              <th scope="col" className={`${thClass} text-right`}>
                Lô cận hạn
              </th>
            </tr>
          </thead>
          <tbody>
            {branches.length === 0 ? (
              <tr>
                <td colSpan={7} className={emptyCellClass}>
                  Chưa có dữ liệu chi nhánh.
                </td>
              </tr>
            ) : (
              branches.map((branch) => (
                <tr key={branch.clinicId}>
                  <BranchHeaderCell branch={branch} />
                  <td className={numCellClass}>{formatVND(branch.totalCollected)}</td>
                  <td className={numCellClass}>{formatVND(branch.outstandingAmount)}</td>
                  <td className={numCellClass}>
                    {ratioText(branch.completedVisits, branch.totalAppointments)}
                  </td>
                  <td className={numCellClass}>
                    {ratioText(
                      branch.cancelledAppointments + branch.noShowAppointments,
                      branch.totalAppointments
                    )}
                  </td>
                  <td className={numCellClass}>{formatChartNumber(branch.lowStockItems)}</td>
                  <td className={numCellClass}>{formatChartNumber(branch.expiringBatches)}</td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className={footHeadClass}>
                Tổng chuỗi
              </th>
              <td className={footCellClass}>{formatVND(totals.totalCollected)}</td>
              <td className={footCellClass}>{formatVND(totals.outstandingAmount)}</td>
              <td className={footCellClass}>
                {ratioText(totals.completedVisits, totals.totalAppointments)}
              </td>
              <td className={footCellClass}>
                {ratioText(
                  totals.cancelledAppointments + totals.noShowAppointments,
                  totals.totalAppointments
                )}
              </td>
              <td className={footCellClass}>{formatChartNumber(totals.lowStockItems)}</td>
              <td className={footCellClass}>{formatChartNumber(totals.expiringBatches)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-[length:var(--text-xs)] text-[var(--color-text-muted)] md:hidden">
        Vuốt ngang để xem thêm cột
      </p>
    </>
  );
}

export function AdminBranchMatrix({
  branches,
  totals
}: {
  branches: AdminBranchOverview[];
  totals: AdminOverviewTotals;
}) {
  const [activeTab, setActiveTab] = useState<MatrixTab>("status");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = TABS.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = index === last ? 0 : index + 1;
    else if (event.key === "ArrowLeft") next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    setActiveTab(TABS[next].id);
    tabRefs.current[next]?.focus();
  }

  return (
    <AdminPanel
      title="Bảng 2 chiều theo chi nhánh"
      description="So sánh lịch hẹn theo trạng thái, tài chính và tồn kho giữa các chi nhánh."
      className="min-w-0"
    >
      <div
        role="tablist"
        aria-label="Chế độ xem bảng theo chi nhánh"
        className="mb-4 flex flex-wrap gap-1 border-b border-[var(--color-border)]"
      >
        {TABS.map((tab, index) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`branch-matrix-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`branch-matrix-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={
                selected
                  ? "-mb-px border-b-2 border-[var(--color-primary)] px-3 py-2 text-[length:var(--text-table)] font-semibold text-[var(--color-primary)]"
                  : "-mb-px border-b-2 border-transparent px-3 py-2 text-[length:var(--text-table)] font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
              }
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id="branch-matrix-panel-status"
        aria-labelledby="branch-matrix-tab-status"
        tabIndex={0}
        hidden={activeTab !== "status"}
        className="min-w-0"
      >
        <StatusMatrix branches={branches} />
      </div>
      <div
        role="tabpanel"
        id="branch-matrix-panel-metrics"
        aria-labelledby="branch-matrix-tab-metrics"
        tabIndex={0}
        hidden={activeTab !== "metrics"}
        className="min-w-0"
      >
        <MetricsMatrix branches={branches} totals={totals} />
      </div>
    </AdminPanel>
  );
}
