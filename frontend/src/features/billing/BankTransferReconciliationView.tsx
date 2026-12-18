"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDateTime, formatVND } from "@/lib/format";
import { bankTransferService, type BankTransferReceipt, type BankTransferStatus } from "@/services/bank-transfer-service";
import { invoiceService } from "@/services/invoice-service";
import type { InvoiceDto } from "@/types/invoice";
import type { PagedResponse } from "@/types/api";

const labels: Record<BankTransferStatus, string> = {
  NeedsReview: "Cần đối soát",
  Manual: "Chờ giao dịch ngân hàng",
  Applied: "Đã ghi khoản thu",
  Matched: "Đã ghép khoản thu"
};

const reasons: Record<string, string> = {
  memo_unmatched: "Nội dung chuyển khoản thiếu mã hóa đơn phù hợp.",
  invoice_missing: "Không tìm thấy hóa đơn trong chi nhánh này.",
  reference_on_another_invoice: "Mã giao dịch đã ghi trên hóa đơn khác.",
  manual_mismatch: "Thông tin ngân hàng khác khoản thu đã ghi.",
  payment_mismatch: "Khoản thu đã ghi có thông tin khác với giao dịch ngân hàng.",
  manual_unconfirmed: "Hóa đơn có khoản chuyển khoản chưa xác nhận qua sao kê.",
  "invoice.paid": "Hóa đơn đã thanh toán đủ.",
  "invoice.cancelled": "Hóa đơn đã hủy.",
  "invoice.overpayment": "Số tiền chuyển vượt công nợ của hóa đơn."
};
const field = "min-h-11 w-full rounded-lg border border-[var(--color-border)] bg-white px-3 text-sm";
const button = "inline-flex min-h-11 items-center justify-center rounded-lg border border-[var(--color-border)] px-4 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50";
const primary = "inline-flex min-h-11 items-center justify-center rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50";

function invoiceId(value: string) {
  return value.trim().match(/(?:^|\/invoices\/)([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(?:[/?#].*)?$/i)?.[1].toLowerCase();
}

function ResolveTransfer({ receipt, onResolved }: { receipt: BankTransferReceipt; onResolved: () => void }) {
  const [lookup, setLookup] = useState(receipt.invoiceId ?? "");
  const [invoice, setInvoice] = useState<InvoiceDto>();
  const [selection, setSelection] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = invoiceId(lookup);
  const confirmed = invoice?.id === id ? invoice : undefined;
  const existing = confirmed?.payments.filter((item) => item.id && item.method?.trim().toLowerCase() === "transfer" &&
    item.amount === receipt.amount && !item.refundedPaymentId && (!item.reference || item.reference.trim().toUpperCase() === receipt.reference) &&
    (!receipt.paymentId || item.id === receipt.paymentId)) ?? [];
  const canAdd = Boolean(confirmed && !receipt.paymentId && confirmed.status !== "Cancelled" &&
    confirmed.outstandingAmount >= receipt.amount && !existing.some((item) => item.reference?.trim().toUpperCase() === receipt.reference));

  async function findInvoice() {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      const invoice = await invoiceService.getById(id);
      setInvoice(invoice);
      setSelection("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được hóa đơn.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-4 space-y-4 rounded-xl border border-teal-200 bg-teal-50/40 p-4" onSubmit={async (event) => {
      event.preventDefault();
      if (!confirmed || !selection || (selection === "new" && !canAdd)) return;
      setBusy(true);
      setError("");
      try {
        await bankTransferService.resolve(receipt.id, {
          invoiceId: confirmed.id, existingPaymentId: selection === "new" ? null : selection, reason: reason.trim()
        });
        onResolved();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Chưa thể đối soát giao dịch.");
      } finally {
        setBusy(false);
      }
    }}>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 space-y-1 text-sm font-semibold">
          <span>Liên kết hóa đơn</span>
          <input className={field} value={lookup} onChange={(event) => {
            setLookup(event.target.value);
            setSelection("");
          }} placeholder="Dán đường dẫn từ trang chi tiết hóa đơn" disabled={busy || Boolean(receipt.paymentId)} />
        </label>
        <button type="button" disabled={!id || busy} onClick={findInvoice} className={button}>Kiểm tra hóa đơn</button>
      </div>
      {confirmed && (
        <div className="space-y-3">
          <p className="text-sm">
            <Link className="font-semibold text-teal-900 underline" href={`/dental/invoices/${confirmed.id}`}>{confirmed.invoiceNumber}</Link>
            {" · "}{confirmed.patientName}{" · Còn phải thu "}<strong>{formatVND(confirmed.outstandingAmount)}</strong>
          </p>
          <label className="block space-y-1 text-sm font-semibold">
            <span>Cách xử lý</span>
            <select className={field} value={selection} required onChange={(event) => setSelection(event.target.value)} disabled={busy}>
              <option value="">Chọn cách xử lý</option>
              {canAdd && <option value="new">Ghi khoản thu {formatVND(receipt.amount)}</option>}
              {existing.map((item) => <option value={item.id!} key={item.id}>Ghép khoản thu · {formatDateTime(item.paidAt)} · {item.reference || "Chưa có mã giao dịch"}</option>)}
            </select>
          </label>
          {!canAdd && existing.length === 0 && <p className="text-sm text-slate-700">Kiểm tra khoản thu gốc và công nợ trước khi xác nhận đối soát.</p>}
          <label className="block space-y-1 text-sm font-semibold">
            <span>Lý do đối soát</span>
            <textarea className={field + " py-2"} rows={2} required minLength={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
          </label>
          <button type="submit" className={primary} disabled={busy || !selection || reason.trim().length < 3}>Xác nhận đối soát</button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
    </form>
  );
}

export function BankTransferReconciliationView() {
  const [filter, setFilter] = useState<BankTransferStatus | "">("NeedsReview");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<PagedResponse<BankTransferReceipt> & { enabled: boolean }>();
  const [active, setActive] = useState<string>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void bankTransferService.list(page, filter, controller.signal).then((value) => {
      if (!controller.signal.aborted) setResult(value);
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Không tải được giao dịch.");
    });
    return () => controller.abort();
  }, [filter, page, revision]);

  function clear() {
    setResult(undefined);
    setError("");
    setActive(undefined);
  }

  return (
    <section aria-labelledby="bank-transfer-heading" className="space-y-5 rounded-2xl border border-[var(--color-border)] bg-white p-5 sm:p-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 id="bank-transfer-heading" className="text-2xl font-semibold tracking-tight">Đối soát VietQR</h1>
        <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1 text-sm font-semibold">
            <span>Trạng thái</span>
            <select value={filter} className={field} onChange={(event) => {
              clear();
              setPage(1);
              setFilter(event.target.value as BankTransferStatus | "");
            }}>
              <option value="">Tất cả giao dịch</option>
              {Object.entries(labels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
            </select>
          </label>
          <button type="button" className={button} onClick={() => {
            clear();
            setRevision((value) => value + 1);
          }}>Làm mới</button>
        </div>
      </div>
      {result?.enabled === false && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">Chi nhánh chưa cấu hình nhận giao dịch ngân hàng tự động.</p>}
      {notice && <p className="text-sm font-semibold text-teal-800" role="status">{notice}</p>}
      {error && <p className="text-sm text-rose-800" role="alert">{error}</p>}
      {!result && !error && <p className="text-sm" role="status">Đang tải giao dịch…</p>}
      {result?.items.length === 0 && <p className="text-sm text-slate-700">Không có giao dịch ở trạng thái đã chọn.</p>}
      {Boolean(result?.items.length) && (
        <ul className="divide-y divide-slate-200">
          {result?.items.map((receipt) => (
            <li key={receipt.id} className="py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="font-semibold">{formatVND(receipt.amount)} <span className="break-all font-normal text-slate-700">· {receipt.reference}</span></p>
                  <p className="text-sm text-slate-600">{labels[receipt.status]}{receipt.bankPaidAt && ` · ${formatDateTime(receipt.bankPaidAt)}`}</p>
                  {receipt.memo && <p className="break-words text-sm text-slate-700">{receipt.memo}</p>}
                  {receipt.reviewReason && <p className="text-sm text-amber-900">{reasons[receipt.reviewReason] ?? "Kiểm tra thông tin trên sao kê."}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {receipt.invoiceId && (
                    <Link href={`/dental/invoices/${receipt.invoiceId}`} className={button}>Xem hóa đơn</Link>
                  )}
                  {receipt.status === "NeedsReview" && (
                    <button type="button" aria-expanded={active === receipt.id} className={button}
                      onClick={() => setActive((value) => value === receipt.id ? undefined : receipt.id)}>
                      {active === receipt.id ? "Đóng" : "Đối soát"}
                    </button>
                  )}
                </div>
              </div>
              {active === receipt.id && (
                <ResolveTransfer receipt={receipt} onResolved={() => {
                  clear();
                  setPage(1);
                  setNotice("Đã đối soát giao dịch.");
                  setRevision((value) => value + 1);
                }} />
              )}
            </li>
          ))}
        </ul>
      )}
      {result && (page > 1 || page * result.pageSize < result.totalCount) && (
        <nav aria-label="Trang giao dịch ngân hàng" className="flex items-center gap-3">
          <button type="button" className={button} disabled={page <= 1} onClick={() => { clear(); setPage(page - 1); }}>Trang trước</button>
          <span className="text-sm">Trang {page}</span>
          <button type="button" className={button} disabled={page * result.pageSize >= result.totalCount} onClick={() => { clear(); setPage(page + 1); }}>Trang sau</button>
        </nav>
      )}
    </section>
  );
}
