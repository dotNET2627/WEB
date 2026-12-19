"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Download, FileSpreadsheet, FileText, Filter, List, Loader2, Pencil, Plus, Search, Upload, X } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { clinicDate } from "@/lib/format";
import { inventoryService } from "@/services/inventory-service";
import { stockDocumentsService as stock, type StockDocumentImportResult, type StockPosting, type StockBalance, type Supplier } from "@/services/stock-documents-service";
import type { ExpiringBatchAlert, InventoryAlerts, InventoryImportResult, InventoryItem } from "@/types/inventory";
import { ItemDialog, PostingDialog, DocumentDetail, money, day, dateLabel, lot, status } from "./InventoryDialogs";
import { InventoryExcelImportDialog } from "./InventoryExcelImportDialog";
import { StockDocumentImportDialog } from "./StockDocumentImportDialog";
import { field, errorMessage } from "./stock-controls";

const titles = { items: "Danh sách", stock: "Tồn kho", receipts: "Nhập kho", issues: "Xuất kho" };
type View = keyof typeof titles;
function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replaceAll("đ", "d").trim();
const options = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
const controls = field + " h-10 min-w-0 flex-1 sm:min-w-36";
const initial = { query: "", category: "", company: "", active: "yes", from: "", to: "", paid: "", item: "", mode: "lot" };
type Row = { id: string; item?: InventoryItem; doc?: StockPosting; [key: string]: string | number | boolean | InventoryItem | StockPosting | undefined | null };
type Catalog = { items: InventoryItem[]; docs: StockPosting[]; quantities: Record<string, number>; balances: StockBalance[]; alerts?: InventoryAlerts; suppliers?: Supplier[] };

export function InventoryWorkspace({ view }: { view: View }) {
  const { user, hasPermission } = useAuth();
  if (!user?.activeClinicId) return <p role="status">Vui lòng chọn chi nhánh.</p>;
  if (!hasPermission("inventory.read")) return <p role="alert">Bạn không có quyền xem kho vật tư.</p>;
  return <Workspace key={user.activeClinicId + view} view={view} />;
}

function Workspace({ view }: { view: View }) {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const receipt = view === "receipts";
  const documents = receipt || view === "issues";
  const canCreate = view !== "stock" && hasPermission(view === "issues" ? "inventory.export" : "inventory.import");
  const [data, setData] = useState<Catalog>({ items: [], docs: [], quantities: {}, balances: [] });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState(initial);
  const [detailed, setDetailed] = useState(false);
  const [sort, setSort] = useState({ key: view === "stock" ? "code" : "date", asc: view === "stock" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editor, setEditor] = useState<InventoryItem | "new" | null>(null);
  const [detail, setDetail] = useState<StockPosting | null>(null);
  const [disposeTarget, setDisposeTarget] = useState<ExpiringBatchAlert | null>(null);
  const [disposeReason, setDisposeReason] = useState("Hết hạn sử dụng");
  const [disposeBusy, setDisposeBusy] = useState(false);
  const [disposeError, setDisposeError] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [stockImportOpen, setStockImportOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<"template" | "export" | null>(null);
  const stockKind = receipt ? "Receipt" as const : "Issue" as const;
  const from = view === "stock" ? filter.from : "";
  const to = view === "stock" ? filter.to : "";
  const invalid = !!(filter.from && filter.to && filter.from > filter.to);
  const filtered = Object.keys(initial).some(k => filter[k as keyof typeof initial] !== initial[k as keyof typeof initial]);

  function change(values: Partial<typeof initial>) {
    setFilter(prev => ({ ...prev, ...values }));
    setPage(1);
  }
  function refresh() {
    setLoading(true);
    setRevision(v => v + 1);
  }
  function saved() {
    showToast(editor !== "new" ? "Đã cập nhật vật tư." : documents ? "Đã lưu phiếu và cập nhật tồn kho." : "Đã tạo vật tư.", "success");
    setEditor(null);
    change(initial);
    setSort({ key: "date", asc: false });
    refresh();
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      if (from && to && from > to) return;
      setLoading(true);
      setError("");
      try {
        const [items, docs, quantities, balances, alerts, suppliers] = await Promise.all([
          inventoryService.listItems(),
          documents ? stock.all(receipt ? "Receipt" : "Issue", signal) : [],
          receipt && detailed ? stock.quantities(signal) : {},
          view === "stock" ? stock.balances(from, to, signal) : [],
          inventoryService.getAlerts(),
          view === "items" ? stock.suppliers("", 1, true, signal).then(page => page.items) : [],
        ]);
        if (!signal.aborted) setData({ items, docs, quantities, balances, alerts, suppliers });
      } catch (err) {
        if (!signal.aborted) setError(errorMessage(err, "Không tải được dữ liệu kho."));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [view, documents, receipt, detailed, from, to, revision]);

  const categories = options(data.items.map(i => i.category));
  const companies = options([...data.items.map(i => i.company ?? ""), ...(data.suppliers ?? []).map(s => s.name)]);
  const itemMap = new Map(data.items.map(i => [i.id, i]));
  const balances = new Map(data.balances.map(b => [b.itemId, b]));
  const query = normalize(filter.query);
  const rows: Row[] = [];
  const columns: Column<Row>[] = [];
  function column(key: string, header: string, align: Column<Row>["align"] = "left", render?: Column<Row>["render"]) {
    columns.push({ key, header, align, sortable: true, render: render ?? (row =>
      <span className={align === "right" ? "whitespace-nowrap tabular-nums" : "break-words"}>{String(row[key] ?? "—")}</span>) });
  }
  const date = (row: Row) => <span className="whitespace-nowrap">{dateLabel(String(row.date))}</span>;
  const amount = (key: string) => function MoneyCell(row: Row) {
    return <span className="whitespace-nowrap tabular-nums">{money(Number(row[key]))}</span>;
  };
  if (!documents) {
    for (const item of data.items) {
      if (query && !normalize(item.code + " " + item.name).includes(query)) continue;
      if (filter.company && item.company !== filter.company || filter.category && item.category !== filter.category) continue;
      if (view === "items" && filter.active && item.isActive !== (filter.active === "yes")) continue;
      const balance = balances.get(item.id);
      rows.push({ ...item, item, date: day(item.createdAt), company: item.company || "—",
        imported: balance?.imported ?? 0, exported: balance?.exported ?? 0, disposed: balance?.disposed ?? 0,
        remaining: balance?.remaining ?? 0 });
    }
    column("code", "Code", "left", row => <span className="font-mono font-semibold text-teal-800">{String(row.code)}</span>);
    column("name", "Tên", "left", row => <span className="font-medium">{String(row.name)}
      {!row.item?.isActive && <span className="ml-2 text-xs text-slate-500">Ngừng dùng</span>}</span>);
    column("category", "Loại");
    column("unit", "Đơn vị");
    column("company", "Nhà cung cấp");
    if (view === "items") {
      column("date", "Ngày tạo", "center", date);
      if (hasPermission("inventory.adjust")) columns.push({ key: "edit", header: "", align: "right", render: row =>
        <button type="button" className="cursor-pointer rounded-lg p-2 text-teal-800 hover:bg-teal-50"
          aria-label={`Sửa ${row.name}`} onClick={() => setEditor(row.item!)}><Pencil size={16} /></button> });
    } else {
      column("imported", "Nhập", "right");
      column("exported", "Xuất", "right");
      column("disposed", "Hủy bỏ", "right");
      column("remaining", "Tồn kho", "right", row =>
        <strong className={Number(row.remaining) <= (row.item?.minimumStock ?? 0) ? "text-amber-700" : "text-teal-800"}>{Number(row.remaining).toLocaleString("vi-VN")}</strong>);
    }
  } else {
    for (const doc of data.docs) {
      if (doc.kind === "Issue" && doc.status === "Cancelled") continue;
      const date = doc.postingDate ?? day(doc.createdAt);
      if (filter.from && date < filter.from || filter.to && date > filter.to) continue;
      if (filter.paid && status(doc) !== filter.paid) continue;
      const reference = lot(doc);
      if (!detailed && query && !normalize(filter.mode === "patient" ? doc.patientName ?? "" : reference).includes(query)) continue;
      const common = { doc, date, lot: reference, patient: doc.patientName, note: doc.note, status: status(doc) };
      if (!detailed) {
        rows.push({ ...common, id: doc.id, total: doc.lines.reduce((sum, l) => sum + l.quantity * l.unitCost, 0) });
      } else {
        doc.lines.forEach((line, i) => {
          if (filter.item && line.itemId !== filter.item) return;
          rows.push({ ...common, id: doc.id + "-" + i, name: line.itemName, unit: line.unit, category: itemMap.get(line.itemId)?.category,
            quantity: line.quantity, remaining: data.quantities[line.batchId], price: line.unitCost,
            total: line.quantity * line.unitCost, expires: line.expirationDate, batch: line.batchNumber });
        });
      }
    }
    column("date", receipt ? "Ngày nhập" : "Ngày xuất", "center", date);
    column("lot", receipt ? "Lô nhập" : "Lô xuất", "left", row =>
      <button type="button" title="Xem phiếu" onClick={() => setDetail(row.doc!)}
        className="max-w-52 cursor-pointer break-all py-2 text-left font-semibold text-teal-800 hover:underline">{String(row.lot)}</button>);
    if (!receipt) column("patient", "Bệnh nhân", "left", row => row.doc?.issuePurpose === "Disposal" ? "Xuất hủy" : row.doc?.patientName || "—");
    if (detailed) {
      column("name", "Tên");
      column("category", "Loại");
      if (!receipt) column("batch", "Lô nhập");
      column("quantity", "Số lượng", "right", row =>
        <span className="whitespace-nowrap tabular-nums">{String(row.quantity)} {row.unit ? String(row.unit) : ""}</span>);
      if (receipt) column("remaining", "Còn lại", "right");
      column("price", "Đơn giá", "right", amount("price"));
      column("total", "Thành tiền", "right", amount("total"));
      column("expires", "Hạn sử dụng", "center", row => dateLabel(String(row.expires)));
    } else {
      column("total", "Tổng tiền", "right", amount("total"));
      columns.push({ key: "note", header: "Ghi chú", render: row => <p className="max-w-sm whitespace-pre-wrap break-words py-2">{row.doc?.note || "—"}</p> });
    }
    if (receipt) column("status", "Trạng thái", "center", row =>
      <span className={`whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ${row.doc?.paid === false ? "bg-amber-50 text-amber-800" : "bg-teal-50 text-teal-800"}`}>{String(row.status)}</span>);
  }

  rows.sort((a, b) => {
    const left = a[sort.key], right = b[sort.key];
    const order = typeof left === "number" && typeof right === "number" ? left - right :
      String(left ?? "").localeCompare(String(right ?? ""), "vi", { numeric: true });
    return sort.asc ? order : -order;
  });
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize)));
  const activeItems = data.items.filter(i => i.isActive);
  const group = receipt ? "Lô nhập" : "Lô xuất";
  const expiredBatches = (data.alerts?.expiringBatches ?? []).filter(batch => batch.isExpired);
  const expiredUnits = expiredBatches.reduce((sum, batch) => sum + batch.quantityOnHand, 0);
  const canDispose = hasPermission("inventory.export");

  async function downloadItemsTemplate() {
    if (busyAction) return;
    setBusyAction("template");
    try {
      saveBlob(await inventoryService.downloadItemsTemplate(), "mau-danh-sach-vat-tu-nha-khoa.xlsx");
      showToast("Đã tải file mẫu danh mục vật tư.", "success");
    } catch (err) {
      showToast(errorMessage(err, "Không tải được file mẫu."), "error");
    } finally {
      setBusyAction(null);
    }
  }

  async function exportItemsExcel() {
    if (busyAction) return;
    setBusyAction("export");
    try {
      saveBlob(await inventoryService.exportItemsExcel(), `danh-sach-vat-tu-${clinicDate().replaceAll("-", "")}.xlsx`);
      showToast("Đã xuất Excel danh sách vật tư.", "success");
    } catch (err) {
      showToast(errorMessage(err, "Không xuất được danh sách vật tư."), "error");
    } finally {
      setBusyAction(null);
    }
  }

  function imported(result: InventoryImportResult) {
    refresh();
    showToast(
      result.skipped > 0
        ? `Đã nhập ${result.imported} vật tư, bỏ qua ${result.skipped} dòng.`
        : `Đã nhập ${result.imported} vật tư.`,
      result.errors.length ? "info" : "success"
    );
  }

  async function downloadStockTemplate() {
    if (busyAction) return;
    setBusyAction("template");
    try {
      saveBlob(
        await stock.documentTemplate(stockKind),
        stockKind === "Receipt" ? "mau-phieu-nhap-kho.xlsx" : "mau-phieu-xuat-kho.xlsx"
      );
      showToast(stockKind === "Receipt" ? "Đã tải file mẫu phiếu nhập kho." : "Đã tải file mẫu phiếu xuất kho.", "success");
    } catch (err) {
      showToast(errorMessage(err, "Không tải được file mẫu."), "error");
    } finally {
      setBusyAction(null);
    }
  }

  async function exportStockExcel() {
    if (busyAction) return;
    setBusyAction("export");
    try {
      const blob = await stock.exportDocuments(stockKind, filter.from || undefined, filter.to || undefined);
      saveBlob(
        blob,
        `${stockKind === "Receipt" ? "phieu-nhap-kho" : "phieu-xuat-kho"}-${clinicDate().replaceAll("-", "")}.xlsx`
      );
      showToast(stockKind === "Receipt" ? "Đã xuất Excel phiếu nhập kho." : "Đã xuất Excel phiếu xuất kho.", "success");
    } catch (err) {
      showToast(errorMessage(err, stockKind === "Receipt" ? "Không xuất được phiếu nhập kho." : "Không xuất được phiếu xuất kho."), "error");
    } finally {
      setBusyAction(null);
    }
  }

  function stockImported(result: StockDocumentImportResult) {
    refresh();
    if (result.imported > 0) {
      showToast(
        result.skipped > 0
          ? `Đã tạo ${result.imported}/${result.totalGroups} phiếu, bỏ qua ${result.skipped} nhóm.`
          : `Đã tạo ${result.imported} phiếu.`,
        result.errors.length ? "info" : "success"
      );
    } else {
      showToast(
        result.errors.length > 0 ? "Không có phiếu nào được tạo. Xem chi tiết lỗi trong hộp thoại." : "Không có phiếu nào được tạo.",
        result.errors.length ? "info" : "success"
      );
    }
  }

  async function disposeExpired() {
    if (!disposeTarget || disposeBusy) return;
    const reason = disposeReason.trim();
    if (!reason) return setDisposeError("Vui lòng nhập lý do hủy lô.");
    setDisposeBusy(true);
    setDisposeError("");
    try {
      await stock.issue({
        requestId: crypto.randomUUID(),
        purpose: "Disposal",
        postingDate: clinicDate(),
        externalReference: disposeTarget.batchNumber.slice(0, 100),
        note: reason.slice(0, 1000),
        lines: [{ itemId: disposeTarget.inventoryItemId, batchId: disposeTarget.batchId, quantity: disposeTarget.quantityOnHand }]
      });
      showToast(`Đã hủy lô ${disposeTarget.batchNumber} (${disposeTarget.quantityOnHand} ${disposeTarget.unit}).`, "success");
      setDisposeTarget(null);
      refresh();
    } catch (err) {
      setDisposeError(errorMessage(err, "Không hủy được lô hàng."));
    } finally {
      setDisposeBusy(false);
    }
  }

  return (
    <section className="w-full min-w-0 max-w-full space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">{titles[view]}</h1>
        {view === "stock" && <Link className="text-sm font-medium text-teal-800 hover:underline" href="/dental/inventory/tools">Kiểm kê và cảnh báo</Link>}
      </div>
      {expiredBatches.length > 0 && (
        <div role="alert" className="flex flex-wrap items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-700" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Có {expiredBatches.length} lô hàng đã hết hạn ({expiredUnits.toLocaleString("vi-VN")} đơn vị) cần xử lý.</p>
            <p className="mt-0.5 text-red-800">Hàng hết hạn không được dùng để xuất sử dụng. Vui lòng xác nhận hủy lô tại trang Tồn kho.</p>
          </div>
          {view !== "stock" && (
            <Link href="/dental/inventory/stock" className="ui-button whitespace-nowrap px-3 py-1.5 text-[length:var(--text-xs)]">Xem lô hết hạn</Link>
          )}
        </div>
      )}
      {view === "stock" && expiredBatches.length > 0 && (
        <section id="expired-batches" aria-labelledby="expired-batches-title" className="w-full min-w-0 max-w-full overflow-hidden rounded-xl border border-red-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-100 bg-red-50/70 px-4 py-3">
            <h2 id="expired-batches-title" className="flex items-center gap-2 text-sm font-semibold text-red-900">
              <AlertTriangle className="size-4" aria-hidden="true" /> Lô hàng đã hết hạn ({expiredBatches.length})
            </h2>
            {!canDispose && <span className="text-xs text-red-800">Bạn cần quyền xuất kho để xác nhận hủy lô.</span>}
          </div>
          <div className="relative w-full min-w-0 max-w-full overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Tên vật tư</th>
                  <th className="px-4 py-2.5">Số lô</th>
                  <th className="px-4 py-2.5">Hạn sử dụng</th>
                  <th className="px-4 py-2.5 text-right">Còn lại</th>
                  <th className="px-4 py-2.5">Tình trạng</th>
                  <th className="px-4 py-2.5"><span className="sr-only">Thao tác</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-red-100">
                {expiredBatches.map(batch => (
                  <tr key={batch.batchId}>
                    <td className="px-4 py-3 font-medium text-slate-900">{batch.itemName}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{batch.batchNumber}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-700">{dateLabel(batch.expirationDate)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-red-800">{batch.quantityOnHand.toLocaleString("vi-VN")} {batch.unit}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex whitespace-nowrap rounded-full bg-red-100 px-2.5 py-1 text-xs font-medium text-red-800">Quá hạn {Math.abs(batch.daysUntilExpiration).toLocaleString("vi-VN")} ngày</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canDispose && (
                        <button type="button" className="ui-button px-2.5 py-1.5 text-[length:var(--text-xs)]"
                          onClick={() => { setDisposeError(""); setDisposeReason("Hết hạn sử dụng"); setDisposeTarget(batch); }}>
                          Xác nhận hủy lô
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <h2 className="flex items-center gap-2 bg-gradient-to-r from-cyan-950 to-teal-700 px-4 py-2.5 text-sm font-semibold text-white">
          <Filter size={16} /> Bộ lọc
        </h2>
        <div className="flex flex-wrap items-center gap-3 p-4">
          {documents && <div className="inline-flex overflow-hidden rounded-lg border border-slate-300">
            {[FileText, List].map((Icon, i) => <button key={i} type="button" title={i ? "Chi tiết" : "Danh sách"}
              aria-label={i ? "Chi tiết" : "Danh sách"} aria-pressed={detailed === !!i}
              onClick={() => { setDetailed(!!i); change({ query: "", item: "", mode: "lot" }); setSort({ key: "date", asc: false }); }}
              className="grid size-10 cursor-pointer place-items-center text-slate-600 hover:bg-teal-50 aria-pressed:bg-teal-800 aria-pressed:text-white"><Icon size={18}/></button>)}
          </div>}
          {detailed ? <select aria-label="Dụng cụ, vật liệu" className={controls + " sm:max-w-sm"} value={filter.item} onChange={e => change({ item: e.target.value })}>
            <option value="">Dụng cụ - vật liệu</option>
            {data.items.map(i => <option key={i.id} value={i.id}>{i.code} · {i.name}</option>)}
          </select> :
            <div className="flex h-10 min-w-48 flex-[1.4] items-center overflow-hidden rounded-lg border border-slate-300 sm:max-w-md">
              {!documents ? <Search size={16} className="ml-3 shrink-0 text-slate-400"/> : receipt ?
                <span className="whitespace-nowrap border-r border-slate-200 bg-slate-50 px-3 py-3 text-sm">{group}</span> :
                <select className="h-full border-r border-slate-200 bg-slate-50 px-2 text-sm" aria-label="Tìm theo" value={filter.mode}
                  onChange={e => change({ mode: e.target.value, query: "" })}><option value="lot">{group}</option><option value="patient">Bệnh nhân</option></select>}
              <input type="search" aria-label="Tìm kiếm" className="h-full min-w-0 flex-1 px-3 text-sm focus-visible:-outline-offset-2"
                placeholder={documents ? "Nhập từ khóa..." : "Tìm theo mã, tên..."} value={filter.query} onChange={e => change({ query: e.target.value })}/>
            </div>}
          {!documents && <>
            <select aria-label="Loại" className={controls} value={filter.category} onChange={e => change({ category: e.target.value })}>
              <option value="">Loại</option>{categories.map(c => <option key={c}>{c}</option>)}
            </select>
            <select aria-label="Nhà cung cấp" className={controls} value={filter.company} onChange={e => change({ company: e.target.value })}>
              <option value="">Nhà cung cấp</option>{companies.map(c => <option key={c}>{c}</option>)}
            </select>
          </>}
          {view === "items" && <select aria-label="Trạng thái" className={controls} value={filter.active} onChange={e => change({ active: e.target.value })}>
            <option value="">Tất cả trạng thái</option><option value="yes">Kích hoạt</option><option value="no">Ngừng dùng</option>
          </select>}
          {receipt && <select aria-label="Trạng thái" className={controls + " sm:max-w-56"} value={filter.paid} onChange={e => change({ paid: e.target.value })}>
            <option value="">Trạng thái</option><option>Đã thanh toán</option><option>Chưa thanh toán</option><option>Đã ghi sổ</option>
          </select>}
          {view !== "items" && <div className="flex h-10 w-full min-w-0 items-center gap-1 rounded-lg border border-slate-300 p-1 text-sm sm:w-80">
            <input aria-label="Từ ngày" type="date" className="min-w-0 flex-1 px-1" value={filter.from} max={filter.to || undefined} onChange={e => change({ from: e.target.value })}/>
            <ArrowRight size={15} className="text-slate-400"/>
            <input aria-label="Đến ngày" type="date" className="min-w-0 flex-1 px-1" value={filter.to} min={filter.from || undefined} onChange={e => change({ to: e.target.value })}/>
          </div>}
          {filtered && <button type="button" className="cursor-pointer text-slate-600" title="Xóa bộ lọc" aria-label="Xóa bộ lọc" onClick={() => change(initial)}><X size={17}/></button>}
          {view === "items" ? (
            <div className="ml-auto flex flex-wrap gap-2">
              {hasPermission("inventory.import") && (
                <>
                  <button type="button" className="ui-button whitespace-nowrap" disabled={loading || !!error || busyAction !== null}
                    onClick={() => void downloadItemsTemplate()}>
                    {busyAction === "template" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FileSpreadsheet className="size-4" aria-hidden="true" />}
                    Tải file mẫu
                  </button>
                  <button type="button" className="ui-button whitespace-nowrap" disabled={loading || !!error || busyAction !== null}
                    onClick={() => setImportOpen(true)}>
                    <Upload className="size-4" aria-hidden="true" /> Nhập Excel
                  </button>
                </>
              )}
              {hasPermission("inventory.read") && (
                <button type="button" className="ui-button whitespace-nowrap" disabled={loading || !!error || busyAction !== null}
                  onClick={() => void exportItemsExcel()}>
                  {busyAction === "export" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
                  Xuất Excel
                </button>
              )}
              {canCreate && (
                <button type="button" className="ui-button-primary whitespace-nowrap" disabled={loading || !!error} onClick={() => setEditor("new")}>
                  <Plus size={16}/>Tạo mới
                </button>
              )}
            </div>
          ) : documents ? (
            <div className="ml-auto flex flex-wrap gap-2">
              {canCreate && (
                <>
                  <button type="button" className="ui-button whitespace-nowrap" disabled={loading || !!error || busyAction !== null}
                    onClick={() => void downloadStockTemplate()}>
                    {busyAction === "template" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <FileSpreadsheet className="size-4" aria-hidden="true" />}
                    Tải file mẫu
                  </button>
                  <button type="button" className="ui-button whitespace-nowrap" disabled={loading || !!error || busyAction !== null}
                    onClick={() => setStockImportOpen(true)}>
                    <Upload className="size-4" aria-hidden="true" /> Nhập Excel
                  </button>
                </>
              )}
              <button type="button" className="ui-button whitespace-nowrap" disabled={loading || !!error || busyAction !== null}
                onClick={() => void exportStockExcel()}>
                {busyAction === "export" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
                Xuất Excel
              </button>
              {canCreate && (
                <button type="button" className="ui-button-primary whitespace-nowrap" disabled={loading || !!error} onClick={() => setEditor("new")}>
                  <Plus size={16}/>Tạo mới
                </button>
              )}
            </div>
          ) : null}
        </div>
      </div>
      {invalid ? <p role="alert" className="text-sm text-red-700">Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</p> :
        <DataTable columns={columns} keyExtractor={r => r.id} data={rows.slice((current - 1) * pageSize, current * pageSize)}
          minWidth={detailed ? "1140px" : view === "stock" ? "945px" : "790px"} isLoading={loading} error={error}
          onRetry={refresh} sortColumn={sort.key} sortDirection={sort.asc ? "asc" : "desc"}
          onSort={key => { setSort({ key, asc: sort.key !== key || !sort.asc }); setPage(1); }}
          page={current} pageSize={pageSize} totalCount={rows.length} onPageChange={setPage}
          onPageSizeChange={size => { setPageSize(size); setPage(1); }} isFiltered={filtered}
          onClearFilter={() => change(initial)} emptyTitle={documents ? "Chưa có phiếu kho" : "Chưa có vật tư"} />}
      {editor && (documents ?
        <PostingDialog receipt={receipt} items={activeItems} onClose={() => setEditor(null)} onSaved={saved}/> :
        <ItemDialog item={editor === "new" ? undefined : editor} companies={companies} categories={categories} onClose={() => setEditor(null)} onSaved={saved}/>)}
      {detail && <DocumentDetail doc={detail} onClose={() => setDetail(null)} onChanged={() => {
        showToast("Đã cập nhật phiếu kho và đồng bộ phiếu chi.", "success");
        refresh();
      }}/>}
      {importOpen && <InventoryExcelImportDialog onClose={() => setImportOpen(false)} onImported={imported}/>}
      {stockImportOpen && documents && (
        <StockDocumentImportDialog kind={stockKind} onClose={() => setStockImportOpen(false)} onImported={stockImported}/>
      )}
      {disposeTarget && (
        <Drawer isOpen title="Xác nhận hủy lô hết hạn"
          description={`${disposeTarget.itemName} · Lô ${disposeTarget.batchNumber}`}
          onClose={() => { if (!disposeBusy) setDisposeTarget(null); }}
          footer={<div className="flex w-full flex-col items-center gap-2">
            {disposeError && <p role="alert" className="text-sm text-red-700">{disposeError}</p>}
            <div className="flex gap-3">
              <button type="button" className="ui-button-primary min-w-32" disabled={disposeBusy} onClick={() => void disposeExpired()}>
                {disposeBusy ? "Đang hủy..." : "Xác nhận hủy"}
              </button>
              <button type="button" className="ui-button min-w-24" disabled={disposeBusy} onClick={() => setDisposeTarget(null)}>Đóng</button>
            </div>
          </div>}>
          <div className="space-y-4 text-sm">
            <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[9rem_1fr]">
              <dt className="text-slate-500">Vật tư</dt>
              <dd className="font-medium text-slate-900">{disposeTarget.itemName}</dd>
              <dt className="text-slate-500">Số lô</dt>
              <dd className="font-mono text-xs text-slate-900">{disposeTarget.batchNumber}</dd>
              <dt className="text-slate-500">Hạn sử dụng</dt>
              <dd className="tabular-nums text-slate-900">
                {dateLabel(disposeTarget.expirationDate)} <span className="text-red-700">(quá hạn {Math.abs(disposeTarget.daysUntilExpiration).toLocaleString("vi-VN")} ngày)</span>
              </dd>
              <dt className="text-slate-500">Số lượng hủy</dt>
              <dd className="font-semibold tabular-nums text-slate-900">{disposeTarget.quantityOnHand.toLocaleString("vi-VN")} {disposeTarget.unit}</dd>
            </dl>
            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium text-slate-800">Lý do hủy *
              <textarea className={field + " min-h-20"} rows={3} maxLength={1000} value={disposeReason}
                disabled={disposeBusy} placeholder="Nhập lý do hủy lô" onChange={e => setDisposeReason(e.target.value)} />
            </label>
            <p className="text-xs text-slate-500">Xác nhận sẽ tạo phiếu xuất hủy cho toàn bộ số lượng còn lại của lô. Lịch sử phiếu vẫn được giữ.</p>
          </div>
        </Drawer>
      )}
    </section>
  );
}
