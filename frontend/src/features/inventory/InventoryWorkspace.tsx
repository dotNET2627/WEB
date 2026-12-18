"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, FileText, Filter, List, Pencil, Plus, Search, X } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { inventoryService } from "@/services/inventory-service";
import { stockDocumentsService as stock, type StockPosting, type StockBalance } from "@/services/stock-documents-service";
import type { InventoryItem } from "@/types/inventory";
import { ItemDialog, PostingDialog, DocumentDetail, money, day, dateLabel, lot, status } from "./InventoryDialogs";
import { field, errorMessage } from "./stock-controls";

const titles = { items: "Danh sách", stock: "Tồn kho", receipts: "Nhập kho", issues: "Xuất kho" };
type View = keyof typeof titles;
const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replaceAll("đ", "d").trim();
const options = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
const controls = field + " h-10 min-w-0 flex-1 sm:min-w-36";
const initial = { query: "", category: "", company: "", active: "yes", from: "", to: "", paid: "", item: "", mode: "lot" };
type Row = { id: string; item?: InventoryItem; doc?: StockPosting; [key: string]: string | number | boolean | InventoryItem | StockPosting | undefined | null };
type Catalog = { items: InventoryItem[]; docs: StockPosting[]; quantities: Record<string, number>; balances: StockBalance[] };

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
        const [items, docs, quantities, balances] = await Promise.all([
          inventoryService.listItems(),
          documents ? stock.all(receipt ? "Receipt" : "Issue", signal) : [],
          receipt && detailed ? stock.quantities(signal) : {},
          view === "stock" ? stock.balances(from, to, signal) : [],
        ]);
        if (!signal.aborted) setData({ items, docs, quantities, balances });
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
  const companies = options(data.items.map(i => i.company ?? ""));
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
    column("company", "Công ty");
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
  return (
    <section className="min-w-0 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">{titles[view]}</h1>
        {view === "stock" && <Link className="text-sm font-medium text-teal-800 hover:underline" href="/dental/inventory/tools">Kiểm kê và cảnh báo</Link>}
      </div>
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
            <select aria-label="Công ty" className={controls} value={filter.company} onChange={e => change({ company: e.target.value })}>
              <option value="">Công ty</option>{companies.map(c => <option key={c}>{c}</option>)}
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
          {canCreate && <button type="button" className="ui-button-primary ml-auto" disabled={loading || !!error} onClick={() => setEditor("new")}><Plus size={16}/>Tạo mới</button>}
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
      {detail && <DocumentDetail doc={detail} onClose={() => setDetail(null)}/>}
    </section>
  );
}
