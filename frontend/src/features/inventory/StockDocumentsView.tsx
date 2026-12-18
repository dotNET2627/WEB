"use client";

import Link from "next/link";
import { ArrowLeft, ClipboardList, PackageMinus, PackagePlus, Truck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { StatusTag, type StatusVariant } from "@/components/ui/status-tag";
import { useAuth } from "@/hooks/useAuth";
import { formatDateTime, formatVND } from "@/lib/format";
import { stockDocumentsService, type StockDocumentKind, type StockDocumentStatus, type StockPosting } from "@/services/stock-documents-service";
import type { PagedResponse } from "@/types/api";
import { button, errorMessage, field, primary, StockPagination, stockPanel } from "./stock-controls";
import { StockPostingForm } from "./StockPostingForm";
import { SupplierDirectory } from "./SupplierDirectory";

const kinds: Record<StockDocumentKind, string> = {
  Receipt: "Phiếu nhập", Count: "Phiếu kiểm kê", Transfer: "Phiếu điều chuyển", Issue: "Phiếu xuất"
};
const status: Record<StockDocumentStatus, { label: string; variant: StatusVariant }> = {
  Posted: { label: "Đã ghi sổ", variant: "success" },
  InTransit: { label: "Đang điều chuyển", variant: "warning" },
  Received: { label: "Đã nhận hàng", variant: "success" },
  Cancelled: { label: "Đã hoàn kho nguồn", variant: "neutral" }
};

export function StockDocumentsView() {
  const { user, isLoading, hasPermission } = useAuth();
  const clinicId = user?.activeClinicId;
  if (isLoading) return <p role="status">Đang kiểm tra quyền truy cập kho…</p>;
  if (!hasPermission("inventory.read")) return <p role="alert">Bạn chưa có quyền xem kho.</p>;
  if (!clinicId) return <p>Chọn chi nhánh ở thanh điều hướng để xem chứng từ.</p>;
  return <ClinicStockDocuments key={clinicId} clinicId={clinicId} />;
}

function ClinicStockDocuments({ clinicId }: { clinicId: string }) {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<"documents" | "suppliers">("documents");
  const [draft, setDraft] = useState<StockDocumentKind>();
  const [query, setQuery] = useState<{ kind: StockDocumentKind | ""; page: number }>({ kind: "", page: 1 });
  const [result, setResult] = useState<PagedResponse<StockPosting>>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canImport = hasPermission("inventory.import");
  const canCount = hasPermission("inventory.adjust");
  const canExport = hasPermission("inventory.export");

  useEffect(() => {
    if (tab !== "documents") return;
    const controller = new AbortController();
    stockDocumentsService.list(query.kind, query.page, controller.signal).then((data) => {
      if (!controller.signal.aborted) setResult(data);
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(errorMessage(cause, "Không tải được chứng từ kho."));
    });
    return () => controller.abort();
  }, [tab, query]);

  function load(kind = query.kind, page = query.page) {
    setResult(undefined);
    setError("");
    setQuery({ kind, page });
  }

  function posted(doc: StockPosting) {
    setNotice(`Đã cập nhật ${doc.number}.`);
    setDraft(undefined);
    load(doc.kind, 1);
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Chứng từ kho</h1>
        <Link className={`${button} inline-flex items-center gap-2`} href="/dental/inventory"><ArrowLeft size={16} aria-hidden="true" /> Kho vật tư</Link>
      </header>
      <nav aria-label="Chứng từ và nhà cung cấp" className="flex flex-wrap gap-2">
        <button type="button" className={tab === "documents" ? primary : button} aria-pressed={tab === "documents"} onClick={() => { setTab("documents"); setDraft(undefined); }}>Chứng từ</button>
        <button type="button" className={tab === "suppliers" ? primary : button} aria-pressed={tab === "suppliers"} onClick={() => { setTab("suppliers"); setDraft(undefined); }}>Nhà cung cấp</button>
      </nav>
      {tab === "suppliers" ? <SupplierDirectory canManage={canImport} /> : draft ? (
        <StockPostingForm key={draft} kind={draft} onClose={() => setDraft(undefined)} onPosted={posted} />
      ) : (
        <>
          <section className={`${stockPanel} flex flex-wrap items-end justify-between gap-3`}>
            <label className="space-y-1 text-sm font-medium">
              <span>Loại chứng từ</span>
              <select className={field} value={query.kind} onChange={(event) => load(event.target.value as StockDocumentKind | "", 1)}>
                <option value="">Tất cả chứng từ</option>
                {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              {canImport && <button type="button" className={`${button} inline-flex gap-2`} onClick={() => setDraft("Receipt")}><PackagePlus size={16} aria-hidden="true" /> Lập phiếu nhập</button>}
              {canCount && <button type="button" className={`${button} inline-flex gap-2`} onClick={() => setDraft("Count")}><ClipboardList size={16} aria-hidden="true" /> Lập phiếu kiểm kê</button>}
              {canExport && <button type="button" className={`${button} inline-flex gap-2`} onClick={() => setDraft("Issue")}><PackageMinus size={16} aria-hidden="true" /> Lập phiếu xuất</button>}
              {canExport && <button type="button" className={`${primary} inline-flex gap-2`} onClick={() => setDraft("Transfer")}><Truck size={16} aria-hidden="true" /> Xuất điều chuyển</button>}
            </div>
          </section>
          {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
          {error && <p role="alert" className="text-sm text-red-700">{error} <button type="button" className="underline" onClick={() => load()}>Thử lại</button></p>}
          {!result && !error && <p role="status">Đang tải chứng từ…</p>}
          {result?.items.length === 0 && <p className={stockPanel}>Chưa có chứng từ.</p>}
          {result?.items.map((doc) => (
            <PostingCard key={doc.id} doc={doc}
              canReceive={canImport && clinicId === doc.destinationClinicId} canCancel={canExport && clinicId === doc.clinicId}
              onClosed={(updated) => { setNotice(`Đã cập nhật ${updated.number}.`); load(); }} />
          ))}
          {result && <StockPagination result={result} onPage={(page) => load(query.kind, page)} />}
        </>
      )}
    </div>
  );
}

function PostingCard({ doc, canReceive, canCancel, onClosed }: {
  doc: StockPosting;
  canReceive: boolean;
  canCancel: boolean;
  onClosed: (doc: StockPosting) => void;
}) {
  const [action, setAction] = useState<"receive" | "cancel">();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function close(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || submitting) return;
    const note = String(new FormData(event.currentTarget).get("note") ?? "").trim();
    setError("");
    setSubmitting(true);
    try {
      onClosed(await stockDocumentsService.close(doc.id, action, note));
      setAction(undefined);
    } catch (cause) {
      setError(errorMessage(cause, "Không cập nhật được phiếu điều chuyển."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <article className={`${stockPanel} space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-semibold">{kinds[doc.kind]} <StatusTag variant={status[doc.status].variant}>{status[doc.status].label}</StatusTag></h2>
          <p className="break-all font-mono text-xs text-[var(--color-text-muted)]">{doc.number}</p>
        </div>
        <time dateTime={doc.createdAt} className="text-sm text-[var(--color-text-muted)]">{formatDateTime(doc.createdAt)}</time>
      </div>
      <p className="text-sm">{doc.clinicName}{doc.destinationClinicName && ` → ${doc.destinationClinicName}`}</p>
      {doc.supplierName && <p className="text-sm">Nhà cung cấp {doc.supplierName}</p>}
      {doc.issuePurpose && <p className="text-sm">{doc.issuePurpose === "Disposal" ? "Xuất hủy theo lô"
        : doc.issuePurpose === "Prescription" ? "Cấp thuốc theo đơn" : "Xuất dùng cho thủ thuật"}</p>}
      {doc.externalReference && <p className="break-words text-sm">Số chứng từ {doc.externalReference}</p>}
      {doc.note && <p className="whitespace-pre-wrap break-words text-sm">{doc.note}</p>}
      <details className="rounded border border-[var(--color-border)]">
        <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Xem {doc.lines.length} dòng và người thao tác</summary>
        <dl className="grid gap-1 px-3 pb-3 text-xs">
          <dt>Người ghi phiếu</dt><dd className="break-all font-mono">{doc.createdBy}</dd>
          {doc.closedAt && <><dt>Người kết thúc phiếu</dt><dd className="break-all font-mono">{doc.closedBy}</dd>
            <dt>Thời điểm</dt><dd>{formatDateTime(doc.closedAt)}</dd></>}
          {doc.closeReason && <><dt>Ghi chú khi kết thúc</dt><dd className="whitespace-pre-wrap break-words">{doc.closeReason}</dd></>}
        </dl>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] border-t border-[var(--color-border)] text-left text-sm">
            <thead><tr>
              <th scope="col" className="p-2">Vật tư</th><th scope="col" className="p-2">Lô và hạn dùng</th>
              <th scope="col" className="p-2 text-right">{doc.kind === "Count" ? "Tồn trước → thực đếm" : "Số lượng"}</th>
              <th scope="col" className="p-2 text-right">Đơn giá</th>
            </tr></thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {doc.lines.map((line) => <tr key={line.batchId}>
                <td className="p-2">{line.itemName} <span className="text-xs text-[var(--color-text-muted)]">{line.itemCode}</span></td>
                <td className="p-2">{line.batchNumber} · {line.expirationDate}</td>
                <td className="p-2 text-right tabular-nums">{line.previousQuantity != null && `${line.previousQuantity} → `}{line.quantity} {line.unit}</td>
                <td className="p-2 text-right tabular-nums">{formatVND(line.unitCost)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </details>
      {doc.status === "InTransit" && !action && (canReceive || canCancel) && (
        <div className="flex flex-wrap gap-2">
          {canReceive && <button type="button" className={primary} onClick={() => setAction("receive")}>Nhận hàng</button>}
          {canCancel && <button type="button" className={button} onClick={() => setAction("cancel")}>Hủy và hoàn kho</button>}
        </div>
      )}
      {action && (
        <form onSubmit={(event) => void close(event)}>
          <fieldset className="space-y-2" disabled={submitting}>
            <label className="block space-y-1 text-sm font-medium">
              <span>{action === "receive" ? "Ghi chú nhận hàng" : "Lý do hủy và hoàn kho"}</span>
              <textarea name="note" className={field} rows={2} maxLength={1000} required={action === "cancel"} />
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={primary}>{submitting ? "Đang ghi…" : action === "receive" ? "Xác nhận đã nhận" : "Xác nhận hoàn kho"}</button>
              <button type="button" className={button} onClick={() => { setError(""); setAction(undefined); }}>Quay lại</button>
            </div>
          </fieldset>
        </form>
      )}
    </article>
  );
}
