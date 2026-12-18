"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, CreditCard, Pencil, Plus, Printer, ReceiptText, RefreshCw, Trash2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatVND } from "@/lib/format";
import { PAYMENT_METHOD_LABELS } from "@/types/invoice";
import type { PatientDetail } from "@/types/patient";
import { balance, financeService, type FinanceGroup, type FinanceLine, type FinanceView, type Receipt } from "@/services/patient-finance";
import { ReceiptPrintModal } from "@/features/billing/print/ReceiptPrintModal";
import { PatientReceiptForm } from "./PatientReceiptForm";
import { ReceiptActionDialog } from "./ReceiptActionDialog";

function Totals({ lines, selected, compact = false, receiptTotal }: {
  lines: FinanceGroup["lines"]; selected: ReadonlySet<string>; compact?: boolean; receiptTotal?: number;
}) {
  const total = lines.reduce((sum, l) => sum + l.total, 0);
  const paid = receiptTotal ?? lines.reduce((sum, l) => sum + l.paid, 0);
  const selectedPaid = lines.reduce((sum, l) => selected.has(l.key) || l.paidConfirmed ? sum + l.paid : sum, 0);
  const stats = [
    { title: compact ? "Tổng tiền" : "Tổng công nợ", value: total, color: "text-rose-700" },
    { title: "Đã thanh toán", value: paid, color: "text-emerald-700" },
    { title: "Còn lại", value: total - selectedPaid, color: "text-amber-700" },
  ];
  return (
    <div className={compact ? "flex flex-wrap gap-x-5 gap-y-1 text-xs" : "grid gap-3 rounded-xl border border-slate-200 bg-white py-4 text-center sm:grid-cols-3 sm:divide-x sm:divide-slate-200"}>
      {stats.map(s => (
        <div key={s.title} className={compact ? "flex items-center gap-2" : "space-y-1 text-sm"}>
          <span className="text-slate-600">{s.title}</span>
          <strong className={s.color + " tabular-nums " + (compact ? "text-sm" : "block text-xl")}>{formatVND(s.value)}</strong>
        </div>
      ))}
    </div>
  );
}

function ProcedureTable({ group, selected, toggle }: {
  group: FinanceGroup; selected: ReadonlySet<string>; toggle: (line: FinanceLine) => void;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 bg-slate-50 px-4 py-3 text-left hover:bg-slate-100">
        <span className="flex flex-wrap items-center gap-2 font-semibold">
          <ChevronDown className={open ? "size-4" : "size-4 -rotate-90"} />
          {group.title}
          <span className="text-xs font-normal text-slate-500">{formatDate(group.date)}</span>
          {!group.invoiceId && <span className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-900">Chưa liên kết hóa đơn</span>}
        </span>
        <Totals lines={group.lines} selected={selected} compact />
      </button>
      {open && <>
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-right text-sm tabular-nums [&_td]:px-3 [&_td]:py-3 [&_th]:px-3 [&_th]:py-3">
            <thead className="border-y border-slate-200 text-xs text-slate-600">
              <tr><th className="text-left">Thủ thuật điều trị</th><th>SL</th><th>Đơn giá</th><th>Thành tiền</th>
                <th>Giảm giá</th><th>Tiền giảm</th><th>Tổng tiền</th>
                <th className="text-center">Lựa chọn</th><th className="text-left">Ghi chú</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {group.lines.map(line => {
                const gross = line.quantity * line.unitPrice;
                const checked = selected.has(line.key) && !line.paidConfirmed;
                return (
                  <tr key={line.key} className={checked ? "bg-teal-50" : "hover:bg-slate-50"}>
                    <td className="min-w-44 max-w-64 whitespace-normal text-left">
                      <div className="font-medium">{line.description}{line.tooth && " · Răng " + line.tooth}</div>
                      {line.doctor && <div className="mt-1 text-xs text-slate-500">{line.doctor}</div>}
                    </td>
                    <td>{line.quantity}</td><td>{formatVND(line.unitPrice)}</td><td>{formatVND(gross)}</td>
                    <td>{gross ? +((gross - line.total) * 100 / gross).toFixed(2) : 0}%</td>
                    <td>{formatVND(gross - line.total)}</td><td>{formatVND(line.total)}</td>
                    <td className="text-center">
                      {line.paidConfirmed
                        ? <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">Đã thanh toán</span>
                        : <input type="checkbox" className="size-4 cursor-pointer accent-teal-700" aria-label={"Chọn " + line.description}
                          checked={checked} onChange={() => toggle(line)} />}
                    </td>
                    <td className="max-w-48 whitespace-normal text-left text-slate-500">{line.note || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {group.estimated && <p className="px-4 pb-3 text-xs text-slate-500">Khoản thu cũ chưa chỉ định thủ thuật được phân bổ theo thứ tự dòng hóa đơn.</p>}
      </>}
    </div>
  );
}

function readSelection(storageKey: string | null, view: FinanceView) {
  const selected = new Set<string>();
  if (!storageKey) return selected;
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (Array.isArray(saved)) {
      const valid = new Map(view.groups.flatMap(group => group.lines.map(line => [line.key, line])));
      for (const key of saved) {
        if (typeof key !== "string") continue;
        const line = valid.get(key);
        if (line && !line.paidConfirmed) selected.add(key);
      }
      if (selected.size) localStorage.setItem(storageKey, JSON.stringify([...selected]));
      else localStorage.removeItem(storageKey);
    }
  } catch {
    // Storage may be disabled or contain a malformed preference.
  }
  return selected;
}

export function PatientFinanceTab({ patient }: { patient: PatientDetail }) {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const canPay = hasPermission("invoices.pay");
  const canCorrect = canPay && hasPermission("invoices.refund");
  const canIssue = hasPermission("invoices.create");
  const selectionKey = user?.id && user.activeClinicId
    ? `finance:selection:${user.id}:${user.activeClinicId}:${patient.id}`
    : null;
  const [data, setData] = useState<FinanceView>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set<string>());
  const summaryRef = useRef<HTMLDivElement>(null);
  const scrollAfterPayment = useRef(false);
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState(false);
  const [action, setAction] = useState<{ receipt: Receipt; mode: "edit" | "delete" } | null>(null);
  const [printing, setPrinting] = useState<Receipt>();
  const [filter, setFilter] = useState("");

  function reload() {
    setData(undefined);
    setError("");
    setRevision(v => v + 1);
  }

  function toggleSelection(line: FinanceLine) {
    const key = line.key;
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelected(next);
    try {
      if (!selectionKey) throw new Error("Missing selection scope");
      if (next.size) localStorage.setItem(selectionKey, JSON.stringify([...next]));
      else localStorage.removeItem(selectionKey);
    } catch {
      showToast("Không thể lưu lựa chọn trên trình duyệt này. Dấu tích chỉ có hiệu lực khi đang mở trang.", "error");
    }
  }

  useEffect(() => {
    let current = true;
    financeService.read(patient.id).then(result => {
      if (!current) return;
      setSelected(readSelection(selectionKey, result));
      setData(result);
    })
      .catch(err => { if (current) setError(err.message || "Không tải được công nợ."); });
    return () => { current = false; };
  }, [patient.id, revision, selectionKey]);

  useEffect(() => {
    if (data && scrollAfterPayment.current) {
      scrollAfterPayment.current = false;
      summaryRef.current?.scrollIntoView({ block: "start" });
    }
  }, [data]);

  async function download(r: Receipt) {
    try {
      const url = URL.createObjectURL(await financeService.image(patient.id, r.id));
      const link = document.createElement("a");
      link.href = url;
      link.download = "phieu-thu-" + r.id + ".jpg";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch { showToast("Không tải được chứng từ.", "error"); }
  }

  async function applySelected() {
    if (paying || !actionable.length || shortfall > 0) return;
    setPaying(true);
    try {
      await financeService.apply(patient.id, actionable.map(line => line.key));
      scrollAfterPayment.current = true;
      showToast(`Đã xác nhận thanh toán ${actionable.length} thủ thuật.`, "success");
      reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Chưa thanh toán được các thủ thuật đã chọn.", "error");
      reload();
    } finally {
      setPaying(false);
    }
  }

  if (error) return <p role="alert" className="text-red-700">{error} <button className="ui-button" onClick={reload}>Thử lại</button></p>;
  if (!data) return <p role="status" className="py-6 text-center text-sm text-slate-500">Đang tải kế hoạch tài chính…</p>;
  const lines = data.groups.flatMap(g => g.lines.map(line => ({ ...line, group: g.title, needsInvoice: !g.invoiceId })));
  const chosen = lines.filter(line => selected.has(line.key));
  const actionable = chosen.filter(line => !line.paidConfirmed);
  const allPaid = lines.length > 0 && lines.every(line => line.paidConfirmed);
  const payableTotal = actionable.reduce((sum, line) => sum + Math.max(0, balance(line)), 0);
  const availableCredit = data.receipts.reduce((sum, receipt) =>
    sum + (!receipt.lockedReason ? receipt.unallocatedAmount ?? 0 : 0), 0);
  const shortfall = Math.max(0, payableTotal - availableCredit);
  const planned = lines.filter(line => line.needsInvoice);
  const receipts = data.receipts.filter(r => !filter || r.method === filter);
  return (
    <section aria-label="Kế hoạch tài chính" className="min-w-0 space-y-4 text-sm text-slate-900">
      <div ref={summaryRef} className="scroll-mt-4 space-y-2" aria-live="polite">
        <Totals lines={lines.filter(line => !line.needsInvoice)} selected={selected}
          receiptTotal={data.receipts.reduce((sum, receipt) => sum + receipt.amount, 0)} />
        <p className="text-xs text-slate-600">Chọn dịch vụ rồi bấm Thanh toán để xác nhận khoản đã thu.</p>
      </div>
      {planned.length > 0 && <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
        Dự kiến <strong>{formatVND(planned.reduce((sum, line) => sum + line.total, 0))}</strong> cho {planned.length} thủ thuật chưa liên kết hóa đơn.
        {" "}Tổng công nợ phía trên chỉ tính các hóa đơn đã phát hành.
      </p>}
      {data.groups.map(g => <ProcedureTable key={g.lines[0]?.key ?? g.title} group={g} selected={selected}
        toggle={toggleSelection} />)}
      {canPay && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="text-sm text-slate-600">
          {actionable.length > 0
            ? <>Đã chọn <strong className="text-slate-900">{actionable.length}</strong> thủ thuật chờ xác nhận thanh toán. Cần phân bổ thêm <strong className="text-teal-800">{formatVND(payableTotal)}</strong>.</>
            : allPaid
              ? <strong className="text-emerald-800">Tất cả dịch vụ đã được thanh toán.</strong>
              : "Chọn các thủ thuật có số dư cần thanh toán."}
          <span className="ml-2">Tiền chưa phân bổ: <strong>{formatVND(availableCredit)}</strong></span>
          {shortfall > 0 && <p id="payment-limit-warning" role="alert" className="mt-1 font-medium text-rose-700">
            Tổng tiền dịch vụ đã chọn vượt số tiền đã thanh toán còn có thể sử dụng {formatVND(shortfall)}. Vui lòng bỏ bớt dịch vụ.
          </p>}
        </div>
        <button type="button" onClick={applySelected} disabled={paying || !actionable.length || shortfall > 0}
          aria-describedby={shortfall > 0 ? "payment-limit-warning" : undefined}
          className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-teal-800 px-4 font-semibold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-50">
          <CreditCard className="size-4" />{paying ? "Đang thanh toán…" : allPaid ? "Đã thanh toán" : "Thanh toán"}
        </button>
      </div>}
      {!lines.length && <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-8 text-center">
        Chưa có thủ thuật hoặc hóa đơn. {canPay && "Bạn vẫn có thể tạo phiếu thu chưa phân bổ. "}
        <Link className="font-medium text-teal-800 underline" href="?tab=treatment-plans">Mở kế hoạch điều trị</Link> để thêm thủ thuật.
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-slate-300 pt-5">
        <h2 className="flex items-center gap-2 text-base font-semibold"><ReceiptText className="size-5 text-teal-700" />Danh sách phiếu thu</h2>
        <div className="flex flex-wrap items-center gap-3">
          {canPay && <button type="button" onClick={() => setCreating(true)}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-teal-800 px-4 font-semibold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-50">
            <Plus className="size-4" /> Tạo phiếu thu
          </button>}
          <select aria-label="Lọc hình thức thanh toán" className="rounded-lg border border-slate-300 bg-white px-3 py-2" value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">Tất cả</option>
            {Object.entries(PAYMENT_METHOD_LABELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
          <button type="button" className="ui-button" onClick={reload} aria-label="Làm mới công nợ"><RefreshCw className="size-4" /></button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[840px] text-left [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3">
          <thead className="bg-slate-50 text-xs text-slate-600"><tr>
            <th>Ngày thu</th><th>Nhân viên thu</th><th>Nguồn thu</th><th>Hình thức</th>
            <th className="text-right">Số tiền</th><th>Nội dung thu</th>
            <th className="sticky right-0 bg-slate-50 text-right">Thao tác</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {receipts.map(r => <tr key={r.id}>
              <td>{formatDate(r.paidAt)}</td><td>{r.collector || "—"}</td><td>{r.source || "—"}</td>
              <td><span className="rounded-md bg-teal-50 px-2 py-1 text-xs font-medium text-teal-800">{PAYMENT_METHOD_LABELS[r.method] || r.method}</span></td>
              <td className={"whitespace-nowrap text-right font-semibold tabular-nums " + (r.amount < 0 ? "text-red-700" : "text-emerald-700")}>{formatVND(r.amount)}</td>
              <td className="max-w-60 break-words">{r.note || (r.unallocatedAmount ? "" : "—")}
                {!!r.unallocatedAmount && <span className="block text-xs text-amber-800">Chưa phân bổ {formatVND(r.unallocatedAmount)}</span>}
                {r.hasImage && <button type="button" onClick={() => download(r)} className="block cursor-pointer text-teal-800 underline">Tải chứng từ</button>}
              </td>
              <td className="sticky right-0 w-40 bg-white">
                <div className="flex justify-end gap-2">
                  <button type="button" aria-label="In phiếu thu" title="In phiếu thu" onClick={() => setPrinting(r)}
                    className="grid size-9 cursor-pointer place-items-center rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50">
                    <Printer className="size-4" />
                  </button>
                  {canCorrect && <>
                    <button type="button" aria-label="Chỉnh sửa phiếu thu" title={r.lockedReason || "Chỉnh sửa phiếu thu"}
                      disabled={!!r.lockedReason} onClick={() => setAction({ receipt: r, mode: "edit" })}
                      className="grid size-9 cursor-pointer place-items-center rounded-lg bg-teal-800 text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-40">
                      <Pencil className="size-4" />
                    </button>
                    <button type="button" aria-label="Xóa phiếu thu" title={r.lockedReason || "Xóa phiếu thu"}
                      disabled={!!r.lockedReason} onClick={() => setAction({ receipt: r, mode: "delete" })}
                      className="grid size-9 cursor-pointer place-items-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40">
                      <Trash2 className="size-4" />
                    </button>
                  </>}
                </div>
              </td>
            </tr>)}
            {!receipts.length && <tr><td colSpan={7} className="h-20 text-center text-slate-500">Chưa có phiếu thu{filter ? " phù hợp" : ""}.</td></tr>}
          </tbody>
        </table>
      </div>
      {action?.mode === "delete" && canCorrect && <ReceiptActionDialog receipt={action.receipt} patient={patient}
        onClose={() => setAction(null)} onSuccess={() => {
          showToast("Đã xóa phiếu thu.", "success");
          setAction(null);
          setFilter("");
          reload();
        }} />}
      {((creating && canPay) || (action?.mode === "edit" && canCorrect)) && (
        <PatientReceiptForm key={action?.receipt.id ?? "create"} patient={patient}
          receipt={action?.receipt} staff={user?.fullName || user?.email || ""}
          choices={lines} selected={chosen} reconcileTransfer={data.reconcileTransfer} canIssue={canIssue}
          onClose={() => { setCreating(false); setAction(null); }} onSuccess={() => {
            setCreating(false);
            setAction(null);
            setFilter("");
            reload();
            showToast(action ? "Đã cập nhật phiếu thu." : "Đã lưu phiếu thu.", "success");
          }} />
      )}
      {printing && <ReceiptPrintModal receipt={printing} patient={patient} lines={lines}
        clinicId={user?.activeClinicId} onClose={() => setPrinting(undefined)} />}
    </section>
  );
}
