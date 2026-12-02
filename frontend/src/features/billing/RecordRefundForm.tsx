"use client";

import { useState, type FormEvent } from "react";
import { formatVND } from "@/lib/format";
import { invoiceService } from "@/services/invoice-service";

const inputClass = "block w-full rounded-[var(--radius)] border border-[var(--color-border-input)] bg-[var(--color-surface)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-teal-600";

export function RecordRefundForm({ invoiceId, paymentId, method, maximum, onClose, onSaved }: {
  invoiceId: string;
  paymentId: string;
  method: string;
  maximum: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const values = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      await invoiceService.recordRefund(invoiceId, paymentId, {
        requestId, amount: Number(values.get("amount")),
        reason: String(values.get("reason") ?? "").trim(), reference: String(values.get("reference") ?? "").trim()
      });
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không ghi nhận được khoản hoàn tiền.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4" onSubmit={(event) => void submit(event)}>
      <fieldset className="space-y-3" disabled={saving}>
        <legend className="px-1 font-semibold">Ghi nhận khoản đã hoàn</legend>
        <p className="text-sm text-[var(--color-text-muted)]">Số tiền còn có thể hoàn {formatVND(maximum)}.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-medium">
            <span>Số tiền hoàn</span>
            <input name="amount" className={inputClass} type="number" min={0.01} max={maximum} step={0.01} required />
          </label>
          <label className="space-y-1 text-sm font-medium">
            <span>Mã tham chiếu hoàn tiền</span>
            <input name="reference" className={inputClass} maxLength={150} required={method.toLowerCase() !== "cash"} />
          </label>
        </div>
        <label className="block space-y-1 text-sm font-medium">
          <span>Lý do hoàn tiền</span>
          <textarea name="reason" className={inputClass} maxLength={1000} rows={2} required />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" required />
          <span>Đã trả tiền bằng phương thức thanh toán gốc.</span>
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="rounded-[var(--radius)] bg-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-[var(--color-primary-contrast)] disabled:opacity-50">
            {saving ? "Đang ghi…" : "Lưu khoản hoàn"}
          </button>
          <button type="button" className="rounded-[var(--radius)] border border-[var(--color-border)] px-3 py-2 text-sm font-semibold" onClick={onClose}>Quay lại</button>
        </div>
      </fieldset>
    </form>
  );
}
