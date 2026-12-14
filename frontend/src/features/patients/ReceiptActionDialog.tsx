"use client";

import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { formatDate, formatVND } from "@/lib/format";
import { financeService, type Receipt } from "@/services/patient-finance";
import { PAYMENT_METHOD_LABELS } from "@/types/invoice";
import type { PatientDetail } from "@/types/patient";

interface Props {
  receipt: Receipt;
  patient: PatientDetail;
  onClose: () => void;
  onSuccess: () => void;
}

export function ReceiptActionDialog({ receipt, patient, onClose, onSuccess }: Props) {
  const applied = receipt.amount - (receipt.unallocatedAmount ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await financeService.remove(patient.id, receipt);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa phiếu thu.");
      setBusy(false);
    }
  }

  return (
    <Drawer isOpen width="default" title="Xóa phiếu thu?" description={patient.fullName}
      onClose={() => { if (!busy) onClose(); }}
      footer={<>
        <button type="button" disabled={busy} onClick={onClose} className="ui-button">Hủy</button>
        <button type="submit" form="receipt-action" disabled={busy}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50">
          <Trash2 className="size-4" />
          {busy ? "Đang xử lý…" : "Xác nhận xóa"}
        </button>
      </>}>
      <form id="receipt-action" onSubmit={submit} className="space-y-4 text-sm text-slate-900">
        <div className="rounded-lg bg-slate-50 p-4">
          <div className="flex flex-wrap justify-between gap-2">
            <span>{formatDate(receipt.paidAt)} · {PAYMENT_METHOD_LABELS[receipt.method] || receipt.method}</span>
            <strong className="text-base">{formatVND(receipt.amount)}</strong>
          </div>
          {receipt.note && <p className="mt-2 break-words text-slate-600">{receipt.note}</p>}
        </div>
        <p>{applied > 0
          ? <>Xóa phiếu sẽ tăng số tiền còn nợ trên hóa đơn thêm <strong>{formatVND(applied)}</strong>. Hóa đơn vẫn được giữ.</>
          : "Phiếu chưa phân bổ nên xóa phiếu sẽ không thay đổi công nợ trên hóa đơn."} Thao tác này không chuyển tiền hoàn cho bệnh nhân.</p>
        {error && <p role="alert" className="text-red-700">{error}</p>}
      </form>
    </Drawer>
  );
}
