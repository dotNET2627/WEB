"use client";

import React, { useState, useEffect, useCallback } from "react";
import type { TreatmentPlanFinancialSummary } from "@/types/treatment-plan";
import { treatmentPlanService } from "@/services/treatment-plan-service";
import {
  Tag,
  Receipt,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Printer,
  Sparkles,
  Calculator
} from "lucide-react";

interface TreatmentFinancialSummaryProps {
  planId: string;
  onUpdated?: () => void;
}

export function TreatmentFinancialSummary({ planId, onUpdated }: TreatmentFinancialSummaryProps) {
  const [summary, setSummary] = useState<TreatmentPlanFinancialSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await treatmentPlanService.getFinancialSummary(planId);
      setSummary(res.data);
    } catch (err) {
      console.error("Lỗi tải bảng tổng kết tài chính:", err);
    } finally {
      setLoading(false);
    }
  }, [planId]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCodeInput.trim()) return;

    setApplying(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await treatmentPlanService.applyPromo(planId, promoCodeInput.trim());
      setSummary(res.data);
      setPromoCodeInput("");
      setSuccessMsg(`Đã áp dụng mã khuyến mãi ${res.data.promotionCode} thành công!`);
      onUpdated?.();
    } catch (err: any) {
      setError(
        err?.response?.data?.detail ||
          err?.message ||
          "Mã khuyến mãi không hợp lệ hoặc không đủ điều kiện áp dụng."
      );
    } finally {
      setApplying(false);
    }
  };

  const handleRemovePromo = async () => {
    setApplying(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await treatmentPlanService.removePromo(planId);
      setSummary(res.data);
      setSuccessMsg("Đã gỡ bỏ mã khuyến mãi.");
      onUpdated?.();
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Không thể gỡ bỏ mã khuyến mãi.");
    } finally {
      setApplying(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="text-center py-10 text-slate-500 text-sm">
        Không thể tải dữ liệu bảng dự toán tài chính.
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Banner Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50 to-indigo-50/50 p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-blue-600 p-2.5 text-white shadow-xs">
            <Calculator className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-slate-900">
              Bảng Dự Toán Tài Chính & Tư Vấn Bệnh Nhân
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Tổng hợp chi phí từ {summary.steps.length} hạng mục điều trị và tự động áp dụng ưu đãi.
            </p>
          </div>
        </div>
        <button
          onClick={handlePrint}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-2xs transition"
        >
          <Printer className="h-4 w-4 text-slate-500" />
          In Bảng Dự Toán
        </button>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left: Chi tiết từng hạng mục */}
        <div className="lg:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xs overflow-hidden">
          <div className="border-b border-[var(--border)] bg-slate-50/70 px-5 py-3.5 flex items-center justify-between">
            <span className="font-bold text-sm text-slate-800 flex items-center gap-2">
              <Receipt className="h-4 w-4 text-blue-600" />
              Chi Tiết Hạng Mục Điều Trị
            </span>
            <span className="text-xs font-medium text-slate-500">
              {summary.steps.length} hạng mục
            </span>
          </div>

          {summary.steps.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Phác đồ chưa có hạng mục nào. Vui lòng thêm hạng mục ở tab Kanban / Timeline.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary.steps.map((step, index) => (
                <div
                  key={step.id}
                  className="flex items-center justify-between px-5 py-3.5 hover:bg-slate-50/50 transition text-sm"
                >
                  <div className="pr-4">
                    <div className="font-medium text-slate-900">
                      {index + 1}. {step.stepName}
                    </div>
                    <div className="text-xs text-slate-500 flex items-center gap-3 mt-0.5">
                      <span>Vị trí: {step.toothNumber ? `R${step.toothNumber}` : "Toàn hàm"}</span>
                      <span>•</span>
                      <span
                        className={
                          step.status === "Completed"
                            ? "text-emerald-600 font-medium"
                            : step.status === "InProgress"
                            ? "text-amber-600 font-medium"
                            : "text-slate-400"
                        }
                      >
                        {step.status === "Completed"
                          ? "Đã hoàn thành"
                          : step.status === "InProgress"
                          ? "Đang điều trị"
                          : "Chưa thực hiện"}
                      </span>
                    </div>
                  </div>
                  <div className="font-semibold text-slate-800 whitespace-nowrap">
                    {step.cost.toLocaleString("vi-VN")} đ
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Khuyến mãi & Tổng kết thanh toán */}
        <div className="space-y-4">
          {/* Card Áp dụng Voucher */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs space-y-3">
            <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Tag className="h-4 w-4 text-blue-600" />
              Mã Khuyến Mãi / Ưu Đãi
            </h4>

            {error && (
              <div className="flex items-start gap-2 rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="flex items-start gap-2 rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {summary.promotionCode ? (
              <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-600" />
                  <div>
                    <div className="text-xs font-bold text-emerald-800">
                      {summary.promotionCode}
                    </div>
                    <div className="text-[11px] text-emerald-600">
                      Giảm {summary.discountAmount.toLocaleString("vi-VN")} đ
                    </div>
                  </div>
                </div>
                <button
                  onClick={handleRemovePromo}
                  disabled={applying}
                  className="rounded-md p-1.5 text-rose-500 hover:bg-rose-100 transition disabled:opacity-50"
                  title="Gỡ bỏ mã khuyến mãi"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <form onSubmit={handleApplyPromo} className="flex gap-2">
                <input
                  type="text"
                  placeholder="Nhập mã voucher..."
                  value={promoCodeInput}
                  onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs font-semibold uppercase focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={applying || !promoCodeInput.trim()}
                  className="shrink-0 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition"
                >
                  {applying ? "..." : "Áp dụng"}
                </button>
              </form>
            )}
          </div>

          {/* Card Tổng Kết Tài Chính */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs space-y-4">
            <h4 className="font-bold text-sm text-slate-900 border-b border-[var(--border)] pb-2.5">
              Tổng Kết Chi Phí Dự Kiến
            </h4>

            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between text-slate-600">
                <span>Tổng chi phí gốc:</span>
                <span className="font-medium text-slate-900">
                  {summary.totalOriginalCost.toLocaleString("vi-VN")} đ
                </span>
              </div>

              <div className="flex items-center justify-between text-emerald-600">
                <span>Chiết khấu / Khuyến mãi:</span>
                <span className="font-semibold">
                  - {summary.discountAmount.toLocaleString("vi-VN")} đ
                </span>
              </div>

              <div className="pt-3 border-t border-dashed border-slate-200 flex items-center justify-between">
                <span className="font-bold text-slate-900">Tổng thanh toán:</span>
                <span className="text-xl font-extrabold text-blue-600">
                  {summary.finalAmount.toLocaleString("vi-VN")} đ
                </span>
              </div>
            </div>

            {summary.estimatedCost > 0 && summary.estimatedCost !== summary.finalAmount && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-500">
                * Chi phí dự kiến ban đầu khi lập phác đồ:{" "}
                <strong>{summary.estimatedCost.toLocaleString("vi-VN")} đ</strong>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
