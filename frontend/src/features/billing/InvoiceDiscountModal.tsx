"use client";

import { useEffect, useState } from "react";
import { invoiceService } from "@/services/invoice-service";
import { promotionService } from "@/services/promotion-service";
import { dentalServiceApi } from "@/services/dental-service";
import { PromoPicker } from "@/features/promotions/promo-picker";
import type { InvoiceDto } from "@/types/invoice";
import type { DiscountValidationResult } from "@/types/promotion";
import type { DentalService } from "@/types/service";
import { formatVND } from "@/lib/format";

interface InvoiceDiscountModalProps {
  invoice: InvoiceDto;
  onClose: () => void;
  onSuccess: () => void;
}

const discountModes = {
  none: "Không giảm giá",
  percent: "Theo %",
  flat: "Số tiền cố định",
  promo: "Mã khuyến mãi",
} as const;

type DiscountMode = keyof typeof discountModes;

export function InvoiceDiscountModal({ invoice, onClose, onSuccess }: InvoiceDiscountModalProps) {
  const initialMode: DiscountMode = invoice.appliedPromoCode
    ? "promo"
    : invoice.discountPercent > 0
    ? "percent"
    : invoice.discountAmount > 0
    ? "flat"
    : "none";

  const [mode, setMode] = useState<DiscountMode>(initialMode);
  const [discountPercent, setDiscountPercent] = useState<number>(invoice.discountPercent || 0);
  const [discountAmount, setDiscountAmount] = useState<number>(
    invoice.appliedPromoCode ? 0 : invoice.discountAmount || 0
  );
  const [promoCode, setPromoCode] = useState<string>(invoice.appliedPromoCode ?? "");
  const [services, setServices] = useState<DentalService[]>([]);
  const [validation, setValidation] = useState<DiscountValidationResult | null>(null);
  const [promoChecking, setPromoChecking] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    dentalServiceApi
      .getActiveServices()
      .then((list) => {
        if (active) setServices(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const serviceIds = [
    ...new Set(invoice.lines.map((l) => l.serviceId).filter((id): id is string => Boolean(id))),
  ];
  const categoryIds = [
    ...new Set(
      invoice.lines
        .map((l) => (l.serviceId ? services.find((s) => s.id === l.serviceId)?.categoryId : undefined))
        .filter((id): id is string => Boolean(id))
    ),
  ];

  useEffect(() => {
    if (mode !== "promo") {
      setValidation(null);
      setPromoError(null);
      setPromoChecking(false);
      return;
    }

    const code = promoCode.trim();
    if (!code) {
      setValidation(null);
      setPromoError(null);
      setPromoChecking(false);
      return;
    }

    let active = true;
    setPromoChecking(true);
    setValidation(null);
    setPromoError(null);

    const timer = setTimeout(async () => {
      try {
        const result = await promotionService.validatePromotion({
          code,
          orderAmount: invoice.subTotal,
          serviceIds: serviceIds.length ? serviceIds : null,
          categoryIds: categoryIds.length ? categoryIds : null,
          patientId: invoice.patientId,
        });
        if (!active) return;
        setValidation(result);
        setPromoError(result.isValid ? null : result.message || "Mã khuyến mãi không hợp lệ.");
      } catch (err: unknown) {
        if (!active) return;
        setValidation(null);
        setPromoError(err instanceof Error ? err.message : "Không kiểm tra được mã khuyến mãi.");
      } finally {
        if (active) setPromoChecking(false);
      }
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, promoCode, invoice.subTotal, invoice.patientId, services]);

  const previewDiscount =
    mode === "percent"
      ? Math.round(invoice.subTotal * (discountPercent / 100))
      : mode === "flat"
      ? discountAmount
      : mode === "promo" && validation?.isValid
      ? validation.discountAmount
      : 0;
  const previewTotal = Math.max(0, invoice.subTotal - previewDiscount);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "promo") {
      if (!promoCode.trim()) {
        setError("Vui lòng nhập hoặc chọn mã khuyến mãi.");
        return;
      }
      if (promoChecking) {
        setError("Đang kiểm tra mã khuyến mãi, vui lòng đợi.");
        return;
      }
      if (!validation?.isValid) {
        setError(promoError || "Mã khuyến mãi không hợp lệ.");
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      await invoiceService.updateDiscount(invoice.id, {
        discountPercent: mode === "percent" ? discountPercent : 0,
        discountAmount: mode === "flat" ? discountAmount : 0,
        promoCode: mode === "promo" ? promoCode.trim().toUpperCase() : null,
      });
      onSuccess();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Không thể cập nhật giảm giá.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Áp dụng / Đổi giảm giá</h2>
            <p className="text-xs text-slate-500">
              Hóa đơn {invoice.invoiceNumber} · {invoice.patientName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-6">
            <div className="flex flex-wrap gap-3">
              {(Object.keys(discountModes) as DiscountMode[]).map((item) => (
                <label key={item} className="flex cursor-pointer items-center gap-1.5 text-sm">
                  <input
                    type="radio"
                    name="invoiceDiscountMode"
                    value={item}
                    checked={mode === item}
                    onChange={() => setMode(item)}
                    className="accent-[var(--color-primary)]"
                  />
                  {discountModes[item]}
                </label>
              ))}
            </div>

            {mode === "percent" && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(Math.min(100, Math.max(0, Number(e.target.value))))}
                  className="w-28 rounded-lg border border-[var(--color-border-input)] px-3 py-2 text-sm focus:border-[var(--color-primary)] focus:outline-none"
                />
                <span className="text-sm text-slate-500">%</span>
              </div>
            )}

            {mode === "flat" && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value)))}
                  className="w-44 rounded-lg border border-[var(--color-border-input)] px-3 py-2 text-sm focus:border-[var(--color-primary)] focus:outline-none"
                />
                <span className="text-sm text-slate-500">₫</span>
              </div>
            )}

            {mode === "promo" && (
              <div className="space-y-2">
                <label htmlFor="edit-invoice-promo" className="block text-sm font-medium text-slate-700">
                  Mã khuyến mãi
                </label>
                <input
                  id="edit-invoice-promo"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="Nhập mã hoặc chọn ở danh sách bên dưới"
                  className="w-full rounded-lg border border-[var(--color-border-input)] px-3 py-2 font-mono text-sm uppercase focus:border-[var(--color-primary)] focus:outline-none"
                />
                {promoChecking && <p className="text-xs text-slate-500">Đang kiểm tra mã khuyến mãi…</p>}
                {!promoChecking && promoError && (
                  <p role="alert" className="text-xs font-medium text-red-700">
                    {promoError}
                  </p>
                )}
                {!promoChecking && validation?.isValid && (
                  <p role="status" className="text-xs font-medium text-emerald-700">
                    Mã hợp lệ · Giảm {formatVND(validation.discountAmount)} · Còn {formatVND(validation.finalAmount)}
                  </p>
                )}

                <PromoPicker
                  patientId={invoice.patientId}
                  orderAmount={invoice.subTotal}
                  serviceIds={serviceIds}
                  categoryIds={categoryIds}
                  sourceType="Invoice"
                  sourceId={invoice.id}
                  selectedCode={promoCode}
                  onSelect={(code) => setPromoCode(code)}
                />
              </div>
            )}

            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Tạm tính</span>
                <span>{formatVND(invoice.subTotal)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>Giảm giá</span>
                <span>- {formatVND(previewDiscount)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                <span>Tổng cộng sau giảm</span>
                <span>{formatVND(previewTotal)}</span>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}
          </div>

          <div className="flex gap-3 border-t border-slate-100 px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-lg border border-slate-300 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving || (mode === "promo" && (promoChecking || !validation?.isValid))}
              className="flex-1 rounded-lg bg-brand py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-50"
            >
              {saving ? "Đang lưu..." : "Lưu giảm giá"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
