"use client";

import { useEffect, useState } from "react";
import { promotionService } from "@/services/promotion-service";
import { DiscountType, type AvailablePromo } from "@/types/promotion";
import { formatVND } from "@/lib/format";

interface PromoPickerProps {
  patientId?: string;
  orderAmount: number;
  serviceIds?: string[];
  categoryIds?: string[];
  sourceType?: string;
  sourceId?: string;
  selectedCode?: string;
  onSelect: (code: string) => void;
}

export function PromoPicker({
  patientId,
  orderAmount,
  serviceIds,
  categoryIds,
  sourceType,
  sourceId,
  selectedCode,
  onSelect,
}: PromoPickerProps) {
  const [items, setItems] = useState<AvailablePromo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const serviceKey = serviceIds?.join(",") ?? "";
  const categoryKey = categoryIds?.join(",") ?? "";

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    promotionService
      .getAvailablePromotions({
        patientId: patientId || undefined,
        orderAmount,
        serviceIds: serviceIds?.length ? serviceIds : undefined,
        categoryIds: categoryIds?.length ? categoryIds : undefined,
        sourceType,
        sourceId,
      })
      .then((data) => {
        if (active) setItems(data);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Không tải được danh sách mã giảm giá.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientId, orderAmount, serviceKey, categoryKey, sourceType, sourceId]);

  if (loading) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
        Đang tải danh sách mã giảm giá khả dụng...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
        {error}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
        Hiện chưa có mã giảm giá nào đang áp dụng.
      </div>
    );
  }

  const normalizedSelected = selectedCode?.trim().toUpperCase();

  return (
    <div className="space-y-2 pt-1">
      <p className="text-xs font-medium text-slate-600">
        Mã giảm giá có sẵn ({items.filter((i) => i.isEligible).length}/{items.length} đủ điều kiện)
      </p>
      <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
        {items.map((item) => {
          const { promo, isEligible, ineligibleReason, estimatedDiscountAmount, remainingUsage, patientRemainingUsage } = item;
          const isSelected = normalizedSelected === promo.code;

          return (
            <div
              key={promo.id}
              className={`flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition ${
                isSelected
                  ? "border-brand bg-brand-soft"
                  : isEligible
                  ? "border-[var(--color-border)] bg-white hover:border-brand/50"
                  : "border-[var(--color-border)] bg-[var(--color-surface-muted)] opacity-65"
              }`}
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded bg-brand-soft px-1.5 py-0.5 font-mono font-bold text-brand">
                    {promo.code}
                  </span>
                  <span className="font-semibold text-slate-800 truncate">{promo.title}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
                  <span className="font-medium text-emerald-700">
                    {promo.discountType === DiscountType.Percentage
                      ? `Giảm ${promo.discountValue}%${promo.maxDiscountAmount ? ` (tối đa ${formatVND(promo.maxDiscountAmount)})` : ""}`
                      : `Giảm ${formatVND(promo.discountValue)}`}
                  </span>
                  {promo.minOrderAmount ? (
                    <span>· Đơn từ {formatVND(promo.minOrderAmount)}</span>
                  ) : null}
                  {remainingUsage !== null && remainingUsage !== undefined ? (
                    <span>· Còn {remainingUsage} lượt</span>
                  ) : null}
                  {patientRemainingUsage !== null && patientRemainingUsage !== undefined ? (
                    <span>· Bạn còn {patientRemainingUsage} lượt</span>
                  ) : null}
                </div>
                {isEligible && estimatedDiscountAmount > 0 && (
                  <p className="text-[11px] font-medium text-emerald-700">
                    Ước tính giảm: -{formatVND(estimatedDiscountAmount)}
                  </p>
                )}
                {!isEligible && ineligibleReason && (
                  <p className="text-[11px] font-medium text-amber-700">{ineligibleReason}</p>
                )}
              </div>

              <button
                type="button"
                disabled={!isEligible}
                onClick={() => onSelect(promo.code)}
                className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  isSelected
                    ? "bg-brand text-white"
                    : isEligible
                    ? "border border-brand/40 bg-white text-brand hover:bg-brand-soft"
                    : "cursor-not-allowed border border-[var(--color-border)] bg-[var(--color-surface-muted)] text-slate-400"
                }`}
              >
                {isSelected ? "Đang chọn" : "Áp dụng"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
