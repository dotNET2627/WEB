"use client";

import { useEffect, useRef, useState } from "react";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { dentalServiceApi } from "@/services/dental-service";
import { invoiceService } from "@/services/invoice-service";
import { patientService } from "@/services/patient-service";
import { promotionService } from "@/services/promotion-service";
import { PromoPicker } from "@/features/promotions/promo-picker";
import type { CreateInvoiceLineRequest, CreateInvoiceRequest } from "@/types/invoice";
import type { DiscountValidationResult } from "@/types/promotion";
import type { DentalService } from "@/types/service";
import type { PatientListItem } from "@/types/patient";
import { formatVND } from "@/lib/format";

interface CreateInvoiceModalProps {
  clinicId: string;
  patientId?: string;
  patientName?: string;
  appointmentId?: string;
  onClose: () => void;
  onSuccess: (invoiceId: string) => void;
}

interface LineItem extends CreateInvoiceLineRequest {
  _key: number;
}

const discountOptions = {
  none: "Không",
  percent: "Theo %",
  flat: "Số tiền cố định",
  promo: "Mã khuyến mãi"
} as const;

type DiscountType = keyof typeof discountOptions;

let _keyCounter = 0;
const nextKey = () => ++_keyCounter;

function emptyLine(): LineItem {
  return { _key: nextKey(), description: "", quantity: 1, unitPrice: 0 };
}

export function CreateInvoiceModal({
  clinicId,
  patientId = "",
  patientName = "",
  appointmentId,
  onClose,
  onSuccess,
}: CreateInvoiceModalProps) {
  const [lines, setLines] = useState<LineItem[]>([emptyLine()]);
  const [chosenPatientId, setChosenPatientId] = useState(patientId ?? "");
  const [chosenPatient, setChosenPatient] = useState<PatientListItem | null>(
    patientId ? { id: patientId, fullName: patientName } as PatientListItem : null
  );
  const patientCache = useRef(new Map<string, PatientListItem>());
  const effectivePatientId = chosenPatientId;
  const effectivePatientName = (patientName && chosenPatientId === patientId ? patientName : "") || chosenPatient?.fullName || "";
  const [discountType, setDiscountType] = useState<DiscountType>("none");
  const [discountPercent, setDiscountPercent] = useState(0);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [promoCode, setPromoCode] = useState("");
  const [promoValidation, setPromoValidation] = useState<DiscountValidationResult | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoChecking, setPromoChecking] = useState(false);
  const [services, setServices] = useState<DentalService[]>([]);
  const [catalogUnavailable, setCatalogUnavailable] = useState(false);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    dentalServiceApi.getActiveServices()
      .then((items) => { if (active) setServices(items); })
      .catch(() => { if (active) setCatalogUnavailable(true); });
    return () => { active = false; };
  }, []);

  const subTotal = lines.reduce(
    (sum, l) => sum + l.quantity * l.unitPrice,
    0
  );

  useEffect(() => {
    if (discountType !== "promo") {
      setPromoValidation(null);
      setPromoError(null);
      setPromoChecking(false);
      return;
    }
    const code = promoCode.trim();
    if (!code) {
      setPromoValidation(null);
      setPromoError(null);
      setPromoChecking(false);
      return;
    }
    if (subTotal <= 0) {
      setPromoValidation(null);
      setPromoError("Thêm dịch vụ có giá trị trước khi kiểm tra mã khuyến mãi.");
      setPromoChecking(false);
      return;
    }
    let active = true;
    setPromoChecking(true);
    setPromoValidation(null);
    setPromoError(null);
    const timer = setTimeout(async () => {
      try {
        const serviceIds = [...new Set(lines.map(l => l.serviceId).filter((id): id is string => Boolean(id)))];
        const categoryIds = [...new Set(lines
          .map(l => l.serviceId ? services.find(s => s.id === l.serviceId)?.categoryId : undefined)
          .filter((id): id is string => Boolean(id)))];
        const result = await promotionService.validatePromotion({
          code,
          orderAmount: subTotal,
          serviceIds: serviceIds.length ? serviceIds : null,
          categoryIds: categoryIds.length ? categoryIds : null,
          patientId: effectivePatientId || null,
        });
        if (!active) return;
        setPromoValidation(result);
        setPromoError(result.isValid ? null : result.message || "Mã khuyến mãi không hợp lệ.");
      } catch (err) {
        if (!active) return;
        setPromoValidation(null);
        setPromoError(err instanceof Error ? err.message : "Không kiểm tra được mã khuyến mãi.");
      } finally {
        if (active) setPromoChecking(false);
      }
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [discountType, promoCode, subTotal, lines, services]);

  const discountValue =
    discountType === "percent"
      ? Math.round(subTotal * (discountPercent / 100))
      : discountType === "flat"
      ? discountAmount
      : discountType === "promo" && promoValidation?.isValid
      ? promoValidation.discountAmount
      : 0;
  const total = Math.max(0, subTotal - discountValue);

  function updateLine(key: number, patch: Partial<LineItem>) {
    setLines((prev) =>
      prev.map((l) => (l._key === key ? { ...l, ...patch } : l))
    );
  }

  function removeLine(key: number) {
    setLines((prev) => prev.filter((l) => l._key !== key));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!effectivePatientId) {
      setError("Vui lòng chọn bệnh nhân.");
      return;
    }
    if (lines.length === 0) {
      setError("Vui lòng thêm ít nhất một dịch vụ.");
      return;
    }
    if (lines.some((l) => !l.description.trim())) {
      setError("Vui lòng nhập mô tả cho tất cả dịch vụ.");
      return;
    }
    if (discountType === "promo") {
      if (!promoCode.trim()) {
        setError("Nhập mã khuyến mãi để áp dụng.");
        return;
      }
      if (promoChecking) {
        setError("Đang kiểm tra mã khuyến mãi, vui lòng đợi.");
        return;
      }
      if (!promoValidation?.isValid) {
        setError(promoError || "Mã khuyến mãi không hợp lệ.");
        return;
      }
    }
    setLoading(true);
    setError(null);

    const body: CreateInvoiceRequest = {
      patientId: effectivePatientId,
      clinicId,
      appointmentId: appointmentId ?? null,
      notes: notes.trim() || null,
      discountPercent: discountType === "percent" ? discountPercent : 0,
      discountAmount: discountType === "flat" ? discountAmount : 0,
      promoCode: discountType === "promo" ? promoCode.trim() : null,
      lines: lines.map(({ description, quantity, unitPrice, serviceId }) => ({
        description, quantity, unitPrice, serviceId
      })),
    };

    try {
      const { id } = await invoiceService.create(body);
      onSuccess(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tạo hóa đơn. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4 shrink-0">
          <h2 className="text-lg font-semibold text-gray-900">
            🧾 Tạo hóa đơn mới
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="overflow-y-auto flex-1 p-6 space-y-5">
            {/* Patient info / picker */}
            {effectivePatientId ? (
              <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-brand/20 bg-brand-soft px-4 py-3 text-sm text-[var(--color-text)]">
                <div className="min-w-0">
                  <p className="break-words">
                    Bệnh nhân:{" "}
                    <span className="font-semibold">
                      {effectivePatientName || "Đã chọn bệnh nhân"}
                    </span>
                    {chosenPatient?.patientCode && (
                      <span className="ml-2 font-mono text-xs text-brand">[{chosenPatient.patientCode}]</span>
                    )}
                    {chosenPatient?.phoneNumber && (
                      <span className="ml-2 text-[var(--color-text-muted)]">· {chosenPatient.phoneNumber}</span>
                    )}
                  </p>
                  {appointmentId && (
                    <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                      Lịch hẹn: {appointmentId.slice(0, 8)}...
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => { setChosenPatientId(""); setChosenPatient(null); }}
                  className="shrink-0 text-xs font-medium text-brand underline hover:text-brand-hover"
                >
                  Đổi bệnh nhân
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                <span className="text-sm font-medium text-gray-700">Bệnh nhân *</span>
                <SearchableSelect<PatientListItem>
                  value={chosenPatientId}
                  onChange={(value) => {
                    setChosenPatientId(value);
                    setChosenPatient(patientCache.current.get(value) ?? null);
                  }}
                  placeholder="Tìm bệnh nhân (tên, mã, SĐT)..."
                  minSearchLength={1}
                  debounceMs={300}
                  maxResults={20}
                  searchFn={async (query) => {
                    const result = await patientService.getPatients({ page: 1, pageSize: 20, search: query });
                    for (const patient of result.items) patientCache.current.set(patient.id, patient);
                    return result.items.map((patient) => ({
                      value: patient.id,
                      label: `${patient.patientCode ? `[${patient.patientCode}] ` : ""}${patient.fullName}${patient.phoneNumber ? ` (${patient.phoneNumber})` : ""}`,
                      data: patient,
                    }));
                  }}
                  getOptionLabel={(option) => option.label}
                  getOptionKey={(option) => option.value}
                />
              </div>
            )}

            {/* Line items */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-gray-700">Dịch vụ</h3>
                <button
                  type="button"
                  onClick={() => setLines((p) => [...p, emptyLine()])}
                  className="text-xs font-medium text-brand hover:underline"
                >
                  + Thêm dịch vụ
                </button>
              </div>

              {catalogUnavailable && <p className="mb-2 text-sm text-red-700">Không thể tải danh mục dịch vụ.</p>}
              <div className="space-y-2">
                {lines.map((line, idx) => (
                  <div
                    key={line._key}
                    className="grid grid-cols-12 gap-2 items-end rounded-lg border border-gray-200 p-3 sm:items-start"
                  >
                    {services.length > 0 && (
                      <select
                        aria-label={`Dịch vụ trong danh mục, dòng ${idx + 1}`}
                        value={line.serviceId ?? ""}
                        onChange={(event) => {
                          const service = services.find((item) => item.id === event.target.value);
                          updateLine(line._key, service
                            ? { serviceId: service.id, description: service.name, unitPrice: service.unitPrice }
                            : { serviceId: undefined });
                        }}
                        className="col-span-12 w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
                      >
                        <option value="">Nhập dịch vụ thủ công</option>
                        {services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
                      </select>
                    )}
                    {/* Description */}
                    <div className="col-span-12 sm:col-span-7">
                      {idx === 0 && (
                        <label className="block text-xs font-medium text-gray-500 mb-1">
                          Mô tả *
                        </label>
                      )}
                      <input
                        type="text"
                        value={line.description}
                        onChange={(e) =>
                          updateLine(line._key, { description: e.target.value })
                        }
                        placeholder="Tên dịch vụ..."
                        className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
                        required
                      />
                    </div>
                    {/* Qty */}
                    <div className="col-span-4 sm:col-span-1">
                      {idx === 0 && (
                        <label className="block text-xs font-medium text-gray-500 mb-1">
                          SL
                        </label>
                      )}
                      <input
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(line._key, {
                            quantity: Math.max(1, Number(e.target.value)),
                          })
                        }
                        className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    {/* Unit price */}
                    <div className="col-span-6 sm:col-span-3">
                      {idx === 0 && (
                        <label className="block text-xs font-medium text-gray-500 mb-1">
                          Đơn giá (₫)
                        </label>
                      )}
                      <input
                        type="number"
                        min={0}
                        value={line.unitPrice}
                        onChange={(e) =>
                          updateLine(line._key, {
                            unitPrice: Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    {/* Remove */}
                    <div className={`col-span-2 flex sm:col-span-1 ${idx === 0 ? "sm:mt-5" : ""} items-center justify-center self-end sm:self-start`}>
                      <button
                        type="button"
                        onClick={() => removeLine(line._key)}
                        disabled={lines.length === 1}
                        className="text-red-400 hover:text-red-600 disabled:opacity-30 text-lg leading-none"
                        title="Xóa dòng"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Discount */}
            <div>
              <h3 className="text-sm font-semibold text-gray-700 mb-2">
                Chiết khấu
              </h3>
              <div className="flex flex-wrap gap-3 mb-3">
                {(Object.keys(discountOptions) as DiscountType[]).map((t) => (
                  <label key={t} className="flex items-center gap-1.5 text-sm cursor-pointer">
                    <input
                      type="radio"
                      name="discountType"
                      value={t}
                      checked={discountType === t}
                      onChange={() => setDiscountType(t)}
                      className="accent-[var(--color-primary)]"
                    />
                    {discountOptions[t]}
                  </label>
                ))}
              </div>
              {discountType === "percent" && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={discountPercent}
                    onChange={(e) =>
                      setDiscountPercent(
                        Math.min(100, Math.max(0, Number(e.target.value)))
                      )
                    }
                    className="w-28 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                  <span className="text-sm text-gray-500">%</span>
                </div>
              )}
              {discountType === "flat" && (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={discountAmount}
                    onChange={(e) =>
                      setDiscountAmount(Math.max(0, Number(e.target.value)))
                    }
                    className="w-40 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                  <span className="text-sm text-gray-500">₫</span>
                </div>
              )}
              {discountType === "promo" && (
                <div className="space-y-1">
                  <label htmlFor="invoice-promo-code" className="block text-sm font-medium">Mã khuyến mãi</label>
                  <input
                    id="invoice-promo-code"
                    value={promoCode}
                    onChange={(event) => setPromoCode(event.target.value.toUpperCase())}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono uppercase focus:border-blue-500 focus:outline-none"
                    required
                    aria-describedby="invoice-promo-help"
                  />
                  {promoChecking && <p className="text-xs text-gray-500">Đang kiểm tra mã khuyến mãi…</p>}
                  {!promoChecking && promoError && <p role="alert" className="text-xs font-medium text-red-700">{promoError}</p>}
                  {!promoChecking && promoValidation?.isValid && (
                    <p role="status" className="text-xs font-medium text-emerald-700">
                      Mã hợp lệ · Giảm {formatVND(promoValidation.discountAmount)} · Còn {formatVND(promoValidation.finalAmount)}
                    </p>
                  )}
                  <p id="invoice-promo-help" className="text-xs text-gray-600">Nếu mã chỉ áp dụng cho dịch vụ hoặc nhóm dịch vụ, chọn dịch vụ từ danh mục.</p>
                  <PromoPicker
                    patientId={effectivePatientId || undefined}
                    orderAmount={subTotal}
                    serviceIds={[...new Set(lines.map(l => l.serviceId).filter((id): id is string => Boolean(id)))]}
                    categoryIds={[...new Set(lines
                      .map(l => l.serviceId ? services.find(s => s.id === l.serviceId)?.categoryId : undefined)
                      .filter((id): id is string => Boolean(id)))]}
                    selectedCode={promoCode}
                    onSelect={(code) => setPromoCode(code)}
                  />
                </div>
              )}
            </div>

            {/* Notes */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Ghi chú
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Ghi chú thêm (tùy chọn)..."
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            {/* Preview totals */}
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 space-y-2 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Tạm tính</span>
                <span>{formatVND(subTotal)}</span>
              </div>
              {discountValue > 0 && (
                <div className="flex justify-between text-green-600">
                  <span>
                    {discountType === "promo" ? "Khuyến mãi" : "Chiết khấu"}{" "}
                    {discountType === "percent" ? `(${discountPercent}%)` : ""}
                  </span>
                  <span>- {formatVND(discountValue)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-base text-gray-900 border-t border-gray-200 pt-2">
                <span>Tổng cộng</span>
                <span>
                  {discountType === "promo" && promoChecking
                    ? "Đang kiểm tra..."
                    : discountType === "promo" && promoError
                    ? "—"
                    : formatVND(total)}
                </span>
              </div>
            </div>

            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex gap-3 border-t border-gray-100 px-6 py-4 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-lg border border-gray-300 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={loading || (discountType === "promo" && (promoChecking || !promoValidation?.isValid))}
              className="flex-1 rounded-lg bg-brand py-2 text-sm font-medium text-white hover:bg-brand-hover transition-colors disabled:opacity-50"
            >
              {loading ? "Đang tạo..." : "Tạo hóa đơn"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
