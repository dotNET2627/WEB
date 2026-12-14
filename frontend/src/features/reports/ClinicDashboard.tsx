"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, Wallet } from "lucide-react";
import { formatVND } from "@/lib/format";
import { reportService } from "@/services/report-service";
import type { ClinicReport, DashboardDebt, DashboardRange } from "@/types/report";
import { ActivityChart, ProceduresChart } from "./DashboardCharts";
import { currentRange, DashboardPeriod, expandRange } from "./DashboardPeriod";

const amounts = [
  { field: "total", label: "Tổng công nợ", column: "Công nợ", color: "text-red-600", badge: "bg-red-50 ring-red-100" },
  { field: "paid", label: "Đã thanh toán", column: "Đã thu", color: "text-emerald-700", badge: "bg-emerald-50 ring-emerald-100" },
  { field: "remaining", label: "Còn lại", column: "Còn nợ", color: "text-orange-600", badge: "bg-orange-50 ring-orange-100" },
] as const;
const pageSize = 8;

function DebtTable({ data }: { data: DashboardDebt[] }) {
  const [page, setPage] = useState(1);
  const pages = Math.ceil(data.length / pageSize);
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  const visible = data.slice((page - 1) * pageSize, page * pageSize);
  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white" aria-label="Công nợ">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <Wallet className="size-5 text-teal-700" />Công nợ
          <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">{data.length} bệnh nhân</span>
        </h2>
        <p className="text-xs text-slate-500">Hóa đơn phát hành trong kỳ còn dư nợ</p>
      </div>
      <dl className="grid divide-y divide-slate-100 px-5 py-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {amounts.map(({ field, label, color }) => (
          <div key={field} className="flex items-center justify-between gap-2 py-2 sm:block sm:px-2 sm:text-center">
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd className={`break-words text-lg font-bold tabular-nums sm:mt-1 sm:text-xl ${color}`}>
              {formatVND(data.reduce((sum, row) => sum + row[field], 0))}
            </dd>
          </div>
        ))}
      </dl>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-y border-slate-100 bg-slate-50 text-slate-700">
            <tr>
              <th scope="col" className="w-1/3 px-5 py-3 font-semibold">Bệnh nhân</th>
              {amounts.map(a => <th key={a.field} scope="col" className="px-3 py-3 text-center font-semibold">{a.column}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map(row => (
              <tr key={row.patientId} className="hover:bg-slate-50">
                <th scope="row" className="px-5 py-3 font-medium text-slate-800">{row.patientName}</th>
                {amounts.map(({ field, color, badge }) => (
                  <td key={field} className="whitespace-nowrap px-3 py-3 text-center">
                    <span className={`rounded-md px-2 py-1 text-xs font-semibold tabular-nums ring-1 ring-inset ${color} ${badge}`}>
                      {formatVND(row[field])}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!data.length && <p className="px-4 py-8 text-center text-sm text-slate-500">Không có hóa đơn còn nợ trong kỳ này.</p>}
      {pages > 1 && (
        <nav aria-label="Phân trang công nợ" className="flex items-center justify-center gap-1 border-t border-slate-100 py-3 text-sm">
          <button aria-label="Trang trước" disabled={page === 1} onClick={() => setPage(page - 1)}
            className="cursor-pointer p-2 disabled:cursor-default disabled:opacity-30"><ChevronLeft className="size-4" /></button>
          {Array.from({ length: Math.min(pages, 5) }, (_, i) => start + i).map(n => (
            <button key={n} aria-current={n === page ? "page" : undefined} onClick={() => setPage(n)}
              className="size-8 cursor-pointer rounded-lg hover:bg-slate-100 aria-[current=page]:bg-teal-700 aria-[current=page]:text-white">{n}</button>
          ))}
          <button aria-label="Trang sau" disabled={page === pages} onClick={() => setPage(page + 1)}
            className="cursor-pointer p-2 disabled:cursor-default disabled:opacity-30"><ChevronRight className="size-4" /></button>
        </nav>
      )}
    </section>
  );
}

function ReportResults({ unit, from, to, revision }: DashboardRange & { revision: number }) {
  const requestKey = [unit, from, to, revision].join("/");
  const [result, setResult] = useState<{ key: string; unit: DashboardRange["unit"]; data: ClinicReport }>();
  const [error, setError] = useState<{ key: string; message: string }>();
  useEffect(() => {
    const controller = new AbortController();
    reportService.getDashboard({ unit, from, to }, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;
        setError(undefined);
        setResult({ key: requestKey, unit, data });
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted)
          setError({ key: requestKey, message: err instanceof Error ? err.message : "Không tải được dữ liệu tổng quan." });
      });
    return () => controller.abort();
  }, [unit, from, to, requestKey]);

  if (error?.key === requestKey) return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error.message}</p>;
  if (!result) return <p role="status" className="min-h-[80vh] rounded-xl bg-white py-24 text-center text-sm text-slate-500">Đang tải báo cáo…</p>;
  const pending = result.key !== requestKey;
  return (
    <div className="relative">
      <div className="space-y-4" aria-busy={pending} inert={pending}>
        <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <ActivityChart data={result.data.activity} unit={result.unit} />
          <ProceduresChart data={result.data.procedures} />
        </div>
        <DebtTable key={result.key} data={result.data.debts} />
      </div>
      {pending && (
        <div role="status" className="absolute inset-0 z-10 flex items-start justify-center pt-4">
          <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-teal-800 shadow-sm">Đang cập nhật…</span>
        </div>
      )}
    </div>
  );
}

export function ClinicDashboard() {
  const [selection, setSelection] = useState(() => currentRange("day"));
  const [revision, setRevision] = useState(0);
  const range = expandRange(selection);
  return (
    <div className="min-w-0 space-y-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">Tổng quan chi nhánh</h1>
        <button className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          onClick={() => setRevision(n => n + 1)}><RefreshCw className="size-4" />Làm mới</button>
      </header>
      <DashboardPeriod value={selection} onChange={setSelection} />
      {range ? <ReportResults revision={revision} {...range} />
        : <p role="alert" className="text-sm text-red-700">Chọn đủ hai mốc thời gian, với mốc bắt đầu không sau mốc kết thúc.</p>}
    </div>
  );
}
