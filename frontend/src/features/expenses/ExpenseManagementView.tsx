"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Eye,
  FileChartColumn,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { clinicDate, formatDate, formatDateTime, formatVND } from "@/lib/format";
import { expenseService } from "@/services/expense-service";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_PAYMENT_METHOD_LABELS,
  EXPENSE_PAYMENT_STATUS_LABELS,
  EXPENSE_SOURCE_LABELS,
  EXPENSE_STATUS_LABELS,
  type ExpenseCategory,
  type ExpenseDto,
  type ExpensePaymentMethod,
  type ExpensePaymentStatus,
  type ExpenseSourceType,
  type ExpenseStatus,
} from "@/types/expense";
import type { FinancialDashboardPreset } from "@/types/report";

interface ExpenseManagementViewProps {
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

function toLocalDateInput(iso: string): string {
  if (!iso) return clinicDate();
  return clinicDate(new Date(iso));
}

function toClinicDateIso(dateStr: string, endOfDay = false): string {
  const suffix = endOfDay ? "T23:59:59.999+07:00" : "T00:00:00.000+07:00";
  return new Date(`${dateStr}${suffix}`).toISOString();
}

function toClinicNoonIso(dateStr: string): string {
  return new Date(`${dateStr}T12:00:00.000+07:00`).toISOString();
}

export function ExpenseManagementView({ clinicId }: ExpenseManagementViewProps) {
  const searchParams = useSearchParams();
  const { hasPermission } = useAuth();
  const { showToast } = useToast();

  const canCreate = hasPermission("expenses.create");
  const canUpdate = hasPermission("expenses.update");
  const canDelete = hasPermission("expenses.delete");
  const canViewReports = hasPermission("reports.view");

  const initialFromParam = searchParams.get("from");
  const initialToParam = searchParams.get("to");
  const hasQueryRange = Boolean(
    initialFromParam && /^\d{4}-\d{2}-\d{2}$/.test(initialFromParam) &&
    initialToParam && /^\d{4}-\d{2}-\d{2}$/.test(initialToParam)
  );

  const [preset, setPreset] = useState<FinancialDashboardPreset>(hasQueryRange ? "custom" : "thisMonth");
  const [fromDate, setFromDate] = useState(() =>
    hasQueryRange ? initialFromParam! : monthStart(clinicDate())
  );
  const [toDate, setToDate] = useState(() =>
    hasQueryRange ? initialToParam! : clinicDate()
  );

  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | "">("");
  const [statusFilter, setStatusFilter] = useState<ExpenseStatus | "">("");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<ExpensePaymentStatus | "">("");
  const [sourceFilter, setSourceFilter] = useState<ExpenseSourceType | "">("");
  const [searchTerm, setSearchTerm] = useState("");

  const [expenses, setExpenses] = useState<ExpenseDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  // Modals / Drawers
  const [editorMode, setEditorMode] = useState<"create" | "edit" | null>(null);
  const [editingExpense, setEditingExpense] = useState<ExpenseDto | null>(null);
  const [detailExpense, setDetailExpense] = useState<ExpenseDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const applyPreset = (next: FinancialDashboardPreset) => {
    setPreset(next);
    const today = clinicDate();
    const calendar = new Date(today);
    const daysAgo = (days: number) => {
      calendar.setUTCDate(calendar.getUTCDate() - days);
      return calendar.toISOString().slice(0, 10);
    };
    if (next === "today") {
      setFromDate(today);
      setToDate(today);
    } else if (next === "last7days") {
      setFromDate(daysAgo(6));
      setToDate(today);
    } else if (next === "thisMonth") {
      setFromDate(monthStart(today));
      setToDate(today);
    } else if (next === "lastMonth") {
      const prev = lastMonthBounds(today);
      setFromDate(prev.from);
      setToDate(prev.to);
    } else if (next === "thisYear") {
      setFromDate(`${today.slice(0, 4)}-01-01`);
      setToDate(today);
    }
  };

  const fetchExpenses = useCallback(async (signal?: AbortSignal) => {
    if (!clinicId) return;
    if (fromDate > toDate) {
      setError("Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await expenseService.list(
        {
          from: toClinicDateIso(fromDate, false),
          to: toClinicDateIso(toDate, true),
          category: categoryFilter,
          status: statusFilter,
          paymentStatus: paymentStatusFilter,
          sourceType: sourceFilter,
          search: searchTerm,
        },
        signal
      );
      if (!signal?.aborted) {
        setExpenses(data);
      }
    } catch (err) {
      if (signal?.aborted) return;
      console.error(err);
      setError("Không thể tải danh sách phiếu chi. Vui lòng thử lại.");
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [clinicId, fromDate, toDate, categoryFilter, statusFilter, paymentStatusFilter, sourceFilter, searchTerm]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchExpenses(controller.signal);
    return () => controller.abort();
  }, [fetchExpenses, revision]);

  const reload = () => setRevision((v) => v + 1);

  const summary = useMemo(() => {
    let paidTotal = 0;
    let paidCount = 0;
    let unpaidTotal = 0;
    let unpaidCount = 0;
    let cancelledCount = 0;

    for (const item of expenses) {
      if (item.status === "Cancelled") {
        cancelledCount++;
        continue;
      }
      if (item.paymentStatus === "Unpaid") {
        unpaidTotal += item.amount;
        unpaidCount++;
      } else {
        paidTotal += item.amount;
        paidCount++;
      }
    }

    return {
      paidTotal,
      paidCount,
      unpaidTotal,
      unpaidCount,
      activeTotal: paidTotal + unpaidTotal,
      activeCount: paidCount + unpaidCount,
      cancelledCount,
    };
  }, [expenses]);

  async function openDetail(item: ExpenseDto) {
    setDetailExpense(item);
    setDetailLoading(true);
    try {
      const fresh = await expenseService.getById(item.id);
      setDetailExpense(fresh);
    } catch {
      // Keep list snapshot if detail fetch fails
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleQuickMarkPaid(item: ExpenseDto) {
    if (!canUpdate || item.status !== "Active" || item.paymentStatus === "Paid") return;
    setBusyId(item.id);
    try {
      await expenseService.update(item.id, {
        category: item.category as ExpenseCategory,
        amount: item.amount,
        expenseDate: item.expenseDate,
        description: item.description,
        reference: item.reference,
        payee: item.payee,
        paymentMethod: (item.paymentMethod as ExpensePaymentMethod) || "Cash",
        paymentStatus: "Paid",
      });
      showToast(`Đã xác nhận thanh toán phiếu chi ${item.voucherNumber}.`, "success");
      reload();
      if (detailExpense?.id === item.id) {
        const fresh = await expenseService.getById(item.id).catch(() => null);
        if (fresh) setDetailExpense(fresh);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Không thể cập nhật trạng thái thanh toán.", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(item: ExpenseDto) {
    if (!canDelete || item.status === "Cancelled") return;
    const warning =
      item.sourceType === "StockReceipt"
        ? `Phiếu chi ${item.voucherNumber} được tạo từ phiếu nhập kho ${item.sourceReference ?? ""}. Hủy phiếu chi sẽ loại khoản này khỏi báo cáo tài chính (không tự động hủy tồn kho). Bạn có chắc chắn muốn hủy?`
        : `Bạn có chắc muốn hủy phiếu chi ${item.voucherNumber} (${formatVND(item.amount)})?`;
    if (!confirm(warning)) return;

    setBusyId(item.id);
    try {
      await expenseService.cancel(item.id);
      showToast(`Đã hủy phiếu chi ${item.voucherNumber}.`, "success");
      if (detailExpense?.id === item.id) setDetailExpense(null);
      reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Không thể hủy phiếu chi.", "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Quản lý Phiếu chi</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Ghi nhận chi phí vận hành, đồng bộ phiếu nhập kho và cơ cấu chi phí trên báo cáo tài chính
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canViewReports && (
            <Link
              href="/dental/reports/financial"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileChartColumn className="size-4 text-teal-700" />
              Báo cáo tài chính
            </Link>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setEditingExpense(null);
                setEditorMode("create");
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-brand-hover"
            >
              <Plus className="size-4" />
              Tạo phiếu chi
            </button>
          )}
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-rose-800">
              Tổng đã chi (vào báo cáo)
            </span>
            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800">
              {summary.paidCount} phiếu
            </span>
          </div>
          <p className="mt-2 text-2xl font-black text-rose-700 tabular-nums">
            {formatVND(summary.paidTotal)}
          </p>
          <p className="mt-1 text-[11px] text-rose-700/80">
            Phiếu hiệu lực & đã thanh toán
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
              Chưa thanh toán / Công nợ
            </span>
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
              {summary.unpaidCount} phiếu
            </span>
          </div>
          <p className="mt-2 text-2xl font-black text-amber-700 tabular-nums">
            {formatVND(summary.unpaidTotal)}
          </p>
          <p className="mt-1 text-[11px] text-amber-700/80">
            Chưa trừ vào dòng tiền thực chi
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Tổng phiếu chi hiệu lực
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
              {summary.activeCount} phiếu
            </span>
          </div>
          <p className="mt-2 text-2xl font-black text-slate-900 tabular-nums">
            {formatVND(summary.activeTotal)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Bao gồm cả đã chi & công nợ nhập kho
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Phiếu đã hủy
            </span>
          </div>
          <p className="mt-2 text-2xl font-black text-slate-600 tabular-nums">
            {summary.cancelledCount}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Không tính vào tổng chi phí & biểu đồ
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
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
                onClick={() => applyPreset(p.id as FinancialDashboardPreset)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  preset === p.id
                    ? "bg-brand text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-2">
            <label className="text-xs font-medium text-slate-600">
              Từ ngày
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setPreset("custom");
                  setFromDate(e.target.value);
                }}
                className="ui-field mt-1 w-full"
              />
            </label>
            <label className="text-xs font-medium text-slate-600">
              Đến ngày
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setPreset("custom");
                  setToDate(e.target.value);
                }}
                className="ui-field mt-1 w-full"
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm mã phiếu, lý do, NCC..."
              className="ui-field w-full pl-9"
            />
          </div>

          <select
            aria-label="Lọc danh mục chi phí"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as ExpenseCategory | "")}
            className="ui-field w-full"
          >
            <option value="">Tất cả danh mục</option>
            {EXPENSE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {EXPENSE_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <select
            aria-label="Lọc trạng thái phiếu chi"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ExpenseStatus | "")}
            className="ui-field w-full"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="Active">Hiệu lực</option>
            <option value="Cancelled">Đã hủy</option>
          </select>

          <select
            aria-label="Lọc trạng thái thanh toán"
            value={paymentStatusFilter}
            onChange={(e) => setPaymentStatusFilter(e.target.value as ExpensePaymentStatus | "")}
            className="ui-field w-full"
          >
            <option value="">Mọi thanh toán</option>
            <option value="Paid">Đã thanh toán</option>
            <option value="Unpaid">Chưa thanh toán</option>
          </select>

          <select
            aria-label="Lọc nguồn phát sinh"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as ExpenseSourceType | "")}
            className="ui-field w-full"
          >
            <option value="">Mọi nguồn phát sinh</option>
            <option value="Manual">Tạo thủ công</option>
            <option value="StockReceipt">Nhập kho</option>
          </select>
        </div>
      </div>

      {/* Table / States */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-400">
          <div className="inline-block size-8 animate-spin rounded-full border-3 border-teal-700 border-t-transparent" />
          <p className="mt-2 text-sm font-medium">Đang tải danh sách phiếu chi...</p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700" role="alert">
          {error}
        </div>
      ) : expenses.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <p className="text-sm font-medium text-slate-600">
            Chưa có phiếu chi nào khớp với bộ lọc hiện tại.
          </p>
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setEditingExpense(null);
                setEditorMode("create");
              }}
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-hover"
            >
              <Plus className="size-4" />
              Tạo phiếu chi đầu tiên
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full min-w-[960px] divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Mã phiếu</th>
                <th className="px-4 py-3 text-left">Ngày chi</th>
                <th className="px-4 py-3 text-left">Danh mục</th>
                <th className="px-4 py-3 text-left">Nội dung / Liên kết</th>
                <th className="px-4 py-3 text-left">Người nhận</th>
                <th className="px-4 py-3 text-left">Phương thức</th>
                <th className="px-4 py-3 text-right">Số tiền</th>
                <th className="px-4 py-3 text-left">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.map((item) => {
                const isCancelled = item.status === "Cancelled";
                const isUnpaid = item.paymentStatus === "Unpaid";
                const isStock = item.sourceType === "StockReceipt";
                return (
                  <tr
                    key={item.id}
                    className={isCancelled ? "bg-slate-50/70 text-slate-400" : "hover:bg-slate-50/70"}
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-bold text-slate-900">
                      <button
                        type="button"
                        onClick={() => void openDetail(item)}
                        className="text-teal-800 hover:underline"
                      >
                        {item.voucherNumber}
                      </button>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                      {formatDate(item.expenseDate)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {EXPENSE_CATEGORY_LABELS[item.category] ?? item.category}
                      </span>
                    </td>
                    <td className="max-w-xs px-4 py-3">
                      <p className={`truncate font-medium ${isCancelled ? "line-through" : "text-slate-800"}`}>
                        {item.description || "—"}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {isStock ? (
                          <Link
                            href="/dental/inventory/receipts"
                            className="inline-flex items-center gap-1 rounded bg-teal-50 px-1.5 py-0.5 font-semibold text-teal-800 hover:underline"
                          >
                            <Package className="size-3" />
                            Nhập kho {item.sourceReference || item.reference || ""}
                          </Link>
                        ) : (
                          item.reference && (
                            <span className="text-slate-500">Ref: {item.reference}</span>
                          )
                        )}
                        {item.createdByName && (
                          <span className="text-slate-400">· Tạo bởi {item.createdByName}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{item.payee || "—"}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                      {EXPENSE_PAYMENT_METHOD_LABELS[item.paymentMethod] ?? item.paymentMethod}
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-3 text-right font-bold tabular-nums ${
                        isCancelled
                          ? "line-through text-slate-400"
                          : isUnpaid
                            ? "text-amber-700"
                            : "text-rose-700"
                      }`}
                    >
                      {formatVND(item.amount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <span
                          className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            isCancelled
                              ? "bg-slate-200 text-slate-600"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {isCancelled ? <XCircle className="size-3" /> : <CheckCircle2 className="size-3" />}
                          {EXPENSE_STATUS_LABELS[item.status] ?? item.status}
                        </span>
                        {!isCancelled && (
                          <span
                            className={`inline-flex w-fit rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              isUnpaid
                                ? "bg-amber-100 text-amber-800"
                                : "bg-blue-50 text-blue-700"
                            }`}
                          >
                            {EXPENSE_PAYMENT_STATUS_LABELS[item.paymentStatus] ?? item.paymentStatus}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openDetail(item)}
                          title="Xem chi tiết"
                          aria-label={`Xem chi tiết ${item.voucherNumber}`}
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Eye className="size-4" />
                        </button>
                        {!isCancelled && isUnpaid && canUpdate && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleQuickMarkPaid(item)}
                            title="Xác nhận đã thanh toán"
                            aria-label={`Xác nhận thanh toán ${item.voucherNumber}`}
                            className="rounded-lg px-2 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                          >
                            Đã chi
                          </button>
                        )}
                        {!isCancelled && canUpdate && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => {
                              setEditingExpense(item);
                              setEditorMode("edit");
                            }}
                            title="Chỉnh sửa"
                            aria-label={`Chỉnh sửa ${item.voucherNumber}`}
                            className="rounded-lg p-1.5 text-teal-800 hover:bg-teal-50 disabled:opacity-50"
                          >
                            <Pencil className="size-4" />
                          </button>
                        )}
                        {!isCancelled && canDelete && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleCancel(item)}
                            title="Hủy phiếu chi"
                            aria-label={`Hủy ${item.voucherNumber}`}
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Detail Drawer */}
      {detailExpense && (
        <Drawer
          isOpen
          width="wide"
          title={`Chi tiết phiếu chi · ${detailExpense.voucherNumber}`}
          description={`${EXPENSE_STATUS_LABELS[detailExpense.status] ?? detailExpense.status} · ${
            EXPENSE_PAYMENT_STATUS_LABELS[detailExpense.paymentStatus] ?? detailExpense.paymentStatus
          }`}
          onClose={() => setDetailExpense(null)}
        >
          <div className="space-y-5 text-sm">
            {detailLoading && <p className="text-xs text-slate-400">Đang làm mới chi tiết...</p>}

            <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-rose-700">
                Số tiền phiếu chi
              </span>
              <p className="mt-1 text-3xl font-black text-rose-700 tabular-nums">
                {formatVND(detailExpense.amount)}
              </p>
            </div>

            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">Mã phiếu chi</dt>
                <dd className="mt-0.5 font-mono font-bold text-slate-900">{detailExpense.voucherNumber}</dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">Ngày chi</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{formatDate(detailExpense.expenseDate)}</dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">Danh mục chi phí</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {EXPENSE_CATEGORY_LABELS[detailExpense.category] ?? detailExpense.category}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">Phương thức thanh toán</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {EXPENSE_PAYMENT_METHOD_LABELS[detailExpense.paymentMethod] ?? detailExpense.paymentMethod}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">Người nhận tiền / NCC</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{detailExpense.payee || "—"}</dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">Người tạo phiếu</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{detailExpense.createdByName || "—"}</dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">Nguồn phát sinh</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {EXPENSE_SOURCE_LABELS[detailExpense.sourceType] ?? detailExpense.sourceType}
                  {detailExpense.sourceType === "StockReceipt" && (
                    <Link
                      href="/dental/inventory/receipts"
                      className="ml-2 text-xs font-semibold text-teal-800 underline"
                    >
                      Mở phiếu nhập kho ({detailExpense.sourceReference || detailExpense.reference})
                    </Link>
                  )}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">Mã chứng từ / Tham chiếu</dt>
                <dd className="mt-0.5 font-mono text-slate-800">{detailExpense.reference || "—"}</dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 sm:col-span-2">
                <dt className="text-xs text-slate-500">Nội dung / Lý do chi</dt>
                <dd className="mt-0.5 whitespace-pre-wrap text-slate-800">{detailExpense.description || "—"}</dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">Thời điểm tạo</dt>
                <dd className="mt-0.5 text-slate-700">{formatDateTime(detailExpense.createdAt)}</dd>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                <dt className="text-xs text-slate-500">Cập nhật gần nhất</dt>
                <dd className="mt-0.5 text-slate-700">{formatDateTime(detailExpense.updatedAt)}</dd>
              </div>
            </dl>

            {detailExpense.status === "Active" && (
              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-4">
                {detailExpense.paymentStatus === "Unpaid" && canUpdate && (
                  <button
                    type="button"
                    disabled={busyId === detailExpense.id}
                    onClick={() => void handleQuickMarkPaid(detailExpense)}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Xác nhận đã thanh toán
                  </button>
                )}
                {canUpdate && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingExpense(detailExpense);
                      setDetailExpense(null);
                      setEditorMode("edit");
                    }}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Chỉnh sửa
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    disabled={busyId === detailExpense.id}
                    onClick={() => void handleCancel(detailExpense)}
                    className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    Hủy phiếu chi
                  </button>
                )}
              </div>
            )}
          </div>
        </Drawer>
      )}

      {/* Create / Edit Drawer */}
      {editorMode && (
        <ExpenseEditorDrawer
          mode={editorMode}
          expense={editingExpense}
          onClose={() => {
            setEditorMode(null);
            setEditingExpense(null);
          }}
          onSaved={(msg) => {
            showToast(msg, "success");
            setEditorMode(null);
            setEditingExpense(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function ExpenseEditorDrawer({
  mode,
  expense,
  onClose,
  onSaved,
}: {
  mode: "create" | "edit";
  expense: ExpenseDto | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const isStockLinked = mode === "edit" && expense?.sourceType === "StockReceipt";
  const [category, setCategory] = useState<ExpenseCategory>(
    (expense?.category as ExpenseCategory) || "Supplies"
  );
  const [amount, setAmount] = useState<string>(expense ? String(expense.amount) : "");
  const [expenseDate, setExpenseDate] = useState<string>(() =>
    expense ? toLocalDateInput(expense.expenseDate) : clinicDate()
  );
  const [payee, setPayee] = useState<string>(expense?.payee ?? "");
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>(
    (expense?.paymentMethod as ExpensePaymentMethod) || "Cash"
  );
  const [paymentStatus, setPaymentStatus] = useState<ExpensePaymentStatus>(
    (expense?.paymentStatus as ExpensePaymentStatus) || "Paid"
  );
  const [reference, setReference] = useState<string>(expense?.reference ?? "");
  const [description, setDescription] = useState<string>(expense?.description ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Số tiền phiếu chi phải lớn hơn 0.");
      return;
    }
    if (!expenseDate) {
      setError("Vui lòng chọn ngày chi.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        category,
        amount: numericAmount,
        expenseDate: toClinicNoonIso(expenseDate),
        payee: payee.trim() || null,
        paymentMethod,
        paymentStatus,
        reference: reference.trim() || null,
        description: description.trim() || null,
      };
      if (mode === "create") {
        await expenseService.create(payload);
        onSaved("Đã tạo phiếu chi mới.");
      } else if (expense) {
        await expenseService.update(expense.id, payload);
        onSaved(`Đã cập nhật phiếu chi ${expense.voucherNumber}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu phiếu chi. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Drawer
      isOpen
      width="wide"
      title={mode === "create" ? "Tạo phiếu chi mới" : `Chỉnh sửa phiếu chi · ${expense?.voucherNumber ?? ""}`}
      onClose={() => !submitting && onClose()}
      footer={
        <div className="flex w-full flex-col gap-2">
          {error && (
            <p className="text-center text-sm text-red-700" role="alert">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="ui-button min-w-24"
            >
              Đóng
            </button>
            <button
              form="expense-editor-form"
              type="submit"
              disabled={submitting}
              className="ui-button-primary min-w-28"
            >
              {submitting ? "Đang lưu..." : mode === "create" ? "Tạo phiếu chi" : "Lưu thay đổi"}
            </button>
          </div>
        </div>
      }
    >
      <form id="expense-editor-form" onSubmit={handleSubmit} className="space-y-4 text-sm">
        {isStockLinked && (
          <div className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900">
            Phiếu chi này được đồng bộ tự động từ phiếu nhập kho{" "}
            <strong>{expense?.sourceReference || expense?.reference}</strong>. Số tiền được khóa để đảm bảo
            khớp với giá trị nhập kho (hãy chỉnh sửa tại <strong>Kho vật tư → Nhập kho</strong> nếu cần thay đổi
            số lượng/đơn giá). Bạn có thể cập nhật trạng thái thanh toán tại đây.
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 font-medium text-slate-800">
            Danh mục chi phí *
            <select
              required
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="ui-field"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {EXPENSE_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 font-medium text-slate-800">
            Ngày chi *
            <input
              type="date"
              required
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="ui-field"
            />
          </label>

          <label className="flex flex-col gap-1.5 font-medium text-slate-800">
            Số tiền (₫) *
            <input
              type="number"
              required
              min={1}
              step="any"
              readOnly={isStockLinked}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="VD: 1500000"
              className={`ui-field ${isStockLinked ? "bg-slate-100 text-slate-500" : ""}`}
            />
          </label>

          <label className="flex flex-col gap-1.5 font-medium text-slate-800">
            Phương thức thanh toán *
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as ExpensePaymentMethod)}
              className="ui-field"
            >
              {Object.entries(EXPENSE_PAYMENT_METHOD_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 font-medium text-slate-800">
            Trạng thái thanh toán *
            <select
              value={paymentStatus}
              onChange={(e) => setPaymentStatus(e.target.value as ExpensePaymentStatus)}
              className="ui-field"
            >
              <option value="Paid">Đã thanh toán (tính vào thực chi)</option>
              <option value="Unpaid">Chưa thanh toán (công nợ)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5 font-medium text-slate-800">
            Người nhận tiền / Nhà cung cấp
            <input
              type="text"
              maxLength={200}
              value={payee}
              onChange={(e) => setPayee(e.target.value)}
              placeholder="VD: Công ty Vật tư Nha khoa ABC"
              className="ui-field"
            />
          </label>
        </div>

        <label className="flex flex-col gap-1.5 font-medium text-slate-800">
          Mã chứng từ / Hóa đơn tham chiếu
          <input
            type="text"
            maxLength={100}
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="VD: HD-NCC-00123"
            className="ui-field"
          />
        </label>

        <label className="flex flex-col gap-1.5 font-medium text-slate-800">
          Nội dung / Lý do chi
          <textarea
            rows={3}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Mô tả chi tiết khoản chi phí..."
            className="ui-field"
          />
        </label>
      </form>
    </Drawer>
  );
}
