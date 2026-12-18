"use client";

import { Fragment, useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { prescriptionService, type Prescription } from "@/services/prescription-service";
import { PackageOpen, PackageMinus, Pill, Plus, Trash2 } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { clinicDate } from "@/lib/format";
import { stockDocumentsService as stock, type IssueRequest, type MaterialLot, type StockPosting } from "@/services/stock-documents-service";
import type { PatientDetail } from "@/types/patient";
import { DocumentDetail, PostingImage, dateLabel, day, lot, money } from "@/features/inventory/InventoryDialogs";
import { errorMessage, field } from "@/features/inventory/stock-controls";

const dateOf = (doc: StockPosting) => doc.postingDate ?? day(doc.createdAt);
const amount = (doc: StockPosting) => doc.lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0);
const pageSize = 20;

export function PatientMaterialsTab({ patient }: { patient: PatientDetail }) {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const [docs, setDocs] = useState<StockPosting[]>([]);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ key: "date", asc: false });
  const [detail, setDetail] = useState<StockPosting | null>(null);

  function refresh() {
    setLoading(true);
    setError("");
    setRevision(r => r + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    stock.all("Issue", controller.signal, patient.id).then(list => {
      if (!controller.signal.aborted) setDocs(list.filter(doc =>
        doc.patientId === patient.id && doc.status === "Posted" &&
        (doc.issuePurpose === "Procedure" || doc.issuePurpose === "Prescription")));
    }).catch(err => {
      if (!controller.signal.aborted) setError(errorMessage(err, "Không tải được phiếu xuất."));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [patient.id, revision]);

  const columns: Column<StockPosting>[] = [
    { key: "date", header: "Ngày xuất", sortable: true, width: "16%", render: d => dateLabel(dateOf(d)) },
    { key: "lot", header: "Lô xuất", sortable: true, width: "21%", render: d =>
      <button type="button" className="cursor-pointer break-all py-3 text-left font-semibold text-teal-800 hover:underline"
        onClick={() => setDetail(d)}>{lot(d)}</button> },
    { key: "items", header: "Tên thuốc / dụng cụ", width: "29%", render: d =>
      <ul className="space-y-1 py-2">{d.lines.map((line, i) =>
        <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span>{line.itemName}</span>
          <span className="whitespace-nowrap text-sm font-medium text-teal-800">{line.quantity} {line.unit}</span>
        </li>)}</ul> },
    { key: "amount", header: "Tổng tiền", sortable: true, align: "right", width: "18%", render: d =>
      <span className="whitespace-nowrap tabular-nums">{money(amount(d))}</span> },
    { key: "note", header: "Ghi chú", render: d => <p className="whitespace-pre-wrap break-words">{d.note || "—"}</p> },
  ];
  const ordered = [...docs].sort((a, b) => {
    const diff = sort.key === "amount" ? amount(a) - amount(b) : sort.key === "lot"
      ? lot(a).localeCompare(lot(b), "vi", { numeric: true }) : dateOf(a).localeCompare(dateOf(b));
    return sort.asc ? diff : -diff;
  });

  return <section aria-label="Dụng cụ vật liệu" className="space-y-4">
    {hasPermission("inventory.export") && <PatientIssue key={revision} patient={patient} onPosted={() => {
      setPage(1);
      setSort({ key: "date", asc: false });
      refresh();
      showToast("Đã tạo phiếu xuất và cập nhật tồn kho.", "success");
    }}/>}
    <h3 className="pt-2 font-semibold">Lịch sử xuất kho</h3>
    <DataTable columns={columns} data={ordered.slice((page-1)*pageSize, page*pageSize)}
      keyExtractor={d => d.id} onRowClick={setDetail} minWidth="700px"
      sortColumn={sort.key} sortDirection={sort.asc ? "asc" : "desc"}
      onSort={key => { setSort({ key, asc: key !== sort.key || !sort.asc }); setPage(1); }}
      page={page} pageSize={pageSize} onPageChange={setPage} totalCount={docs.length}
      isLoading={loading} error={error} onRetry={refresh} emptyTitle="Chưa có phiếu xuất kho"/>
    {detail && <DocumentDetail doc={detail} onClose={() => setDetail(null)}/>}
  </section>;
}

type Row = { key: string; medicine: boolean; batchId: string; quantity: string };
type Catalog = { materials: MaterialLot[]; medicines: MaterialLot[]; orders: Prescription[] };
const cell = "px-3 py-3 text-left text-sm";
const label = "flex min-w-0 flex-col gap-1.5 text-sm font-medium text-slate-800";

// The lots arrive in expiry order. Reserve only the selected orders, including split batches.
function allocate(orders: Prescription[], lots: MaterialLot[], omitted: Set<string>) {
  const left = new Map(lots.map(l => [l.batchId, l.available]));
  const groups = orders.map(rx => {
    const selected = !omitted.has(rx.id);
    const required = new Map<string, { name: string; unit: string; quantity: number }>();
    for (const line of rx.lines) {
      if (!line.inventoryItemId) continue;
      const old = required.get(line.inventoryItemId);
      required.set(line.inventoryItemId, { name: line.name, unit: line.unit, quantity: (old?.quantity ?? 0) + line.quantity });
    }
    const entries = Array.from(required, ([id, item]) => {
      let missing = item.quantity;
      const parts: { lot: MaterialLot; quantity: number }[] = [];
      if (selected) for (const lot of lots) {
        if (lot.itemId !== id || lot.unit !== item.unit) continue;
        const available = left.get(lot.batchId) ?? 0;
        const quantity = Math.min(available, missing);
        if (!quantity) continue;
        left.set(lot.batchId, available - quantity);
        parts.push({ lot, quantity });
        missing -= quantity;
        if (!missing) break;
      }
      return { id, ...item, parts, missing: selected ? missing : 0 };
    });
    return { rx, selected, entries };
  });
  return { groups, left };
}

function PatientIssue({ patient, onPosted }: { patient: PatientDetail; onPosted: () => void }) {
  const { hasPermission } = useAuth();
  const readOrders = !!hasPermission("prescriptions.read");
  const canDispense = !!hasPermission("prescriptions.dispense");
  const [requestId] = useState(() => crypto.randomUUID());
  const [date, setDate] = useState(() => clinicDate());
  const [catalog, setCatalog] = useState<Catalog>();
  const [omitted, setOmitted] = useState(new Set<string>());
  const [rows, setRows] = useState<Row[]>([]);
  const [image, setImage] = useState("");
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    Promise.all([stock.materialLots(signal), stock.materialLots(signal, true),
      readOrders ? prescriptionService.pending(patient.id, signal) : Promise.resolve([])])
      .then(([materials, medicines, orders]) => {
        if (signal.aborted) return;
        setCatalog({ materials, medicines, orders: orders.filter(rx => rx.status === "Issued"
          ? canDispense && rx.lines.every(l => l.inventoryItemId) : rx.canEditDraft) });
      }).catch(err => {
        if (!signal.aborted) setError(errorMessage(err, "Không tải được dữ liệu xuất kho."));
      });
    return () => controller.abort();
  }, [patient.id, readOrders, canDispense, retry]);

  if (!catalog) return error
    ? <p role="alert" className="text-sm text-red-700">{error} <button className="underline" onClick={() => { setError(""); setRetry(retry + 1); }}>Thử lại</button></p>
    : <p className="text-sm text-slate-500">Đang tải thuốc và dụng cụ…</p>;

  const available = [...catalog.materials, ...catalog.medicines].filter(l => l.receivedDate <= date);
  const byId = new Map(available.map(l => [l.batchId, l]));
  const { groups, left } = allocate(catalog.orders, available, omitted);
  const used = new Set(rows.map(r => r.batchId));
  const selections = rows.map(row => {
    const current = byId.get(row.batchId);
    const choices = (row.medicine ? catalog!.medicines : catalog!.materials)
      .filter(l => l.batchId === row.batchId || (!used.has(l.batchId) && (left.get(l.batchId) ?? 0) > 0));
    const batches = choices.filter(l => l.itemId === current?.itemId);
    const items = [...new Map(choices.map(l => [l.itemId, l])).values()];
    return { row, current, choices, batches, items };
  });
  const lines: IssueRequest["lines"] = groups.flatMap(({ rx, entries }) => entries.flatMap(entry =>
    entry.parts.map(({ lot, quantity }) => ({ itemId: lot.itemId, batchId: lot.batchId, quantity, prescriptionId: rx.id }))));
  const shortage = groups.some(group => group.entries.some(entry => entry.missing));
  for (const { row, current } of selections) if (current)
    lines.push({ itemId: current.itemId, batchId: current.batchId, quantity: Number(row.quantity) });
  const total = lines.reduce((sum, line) => sum + byId.get(line.batchId!)!.unitCost * line.quantity, 0);
  const numbers = [...new Set(lines.map(line => byId.get(line.batchId!)!.batchNumber))];
  const reference = numbers.join(", ");

  function patch(row: Row, changes: Partial<Row>) {
    setError("");
    setRows(prev => prev.map(r => r.key === row.key ? { ...r, ...changes } : r));
  }

  function add(medicine: boolean) {
    setError("");
    setRows([...rows, { key: crypto.randomUUID(), medicine, batchId: "", quantity: "1" }]);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || reading || shortage || !lines.length) return;
    if (used.size !== rows.length || selections.some(({row, current}) =>
        !current || Number(row.quantity) > (left.get(row.batchId) ?? 0)))
      return setError("Kiểm tra lại lô và số lượng của từng dòng.");
    setError("");
    setConfirm(true);
  }

  async function post() {
    if (busy) return;
    setBusy(true);
    try {
      await stock.issue({ requestId, purpose: "Procedure", patientId: patient.id, postingDate: date,
        externalReference: reference.length <= 100 ? reference : numbers.length + " lô",
        lines, imageDataUrl: image || undefined, note: note.trim() || "Xuất kho cho bệnh nhân" });
      onPosted();
    } catch (err) {
      setError(errorMessage(err, "Không lưu được phiếu xuất."));
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }

  return <form onSubmit={submit} aria-label="Phiếu xuất kho" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
    <fieldset disabled={busy || confirm} className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <h3 className="flex items-center gap-2 font-semibold"><PackageMinus className="text-teal-700" size={19}/>Phiếu xuất kho</h3>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="ui-button" disabled={rows.length >= 50} onClick={() => add(false)}>
            <Plus size={16}/>Thêm dụng cụ
          </button>
          <button type="button" className="ui-button" disabled={rows.length >= 50} onClick={() => add(true)}>
            <Pill size={16}/>Thêm thuốc
          </button>
        </div>
      </div>
      <div className="grid items-start gap-4 p-4 sm:grid-cols-2">
        <div className={label}>
          <span>Lô xuất *</span>
          {!rows.length && <input className={field} aria-label="Lô xuất" readOnly value={reference} placeholder="Chọn thuốc hoặc dụng cụ bên dưới"/>}
          {selections.map(({ row, current, batches }, i) =>
            <label key={row.key} className="flex min-w-0 items-center gap-2">
              {rows.length > 1 && <span className="w-1/3 shrink-0 truncate" title={current?.itemName}>
                {i + 1}. {current?.itemName ?? "Chưa chọn"}
              </span>}
              {batches.length > 1
                ? <select className={field + " min-w-0"} aria-label={"Lô xuất " + (i+1)}
                    value={row.batchId} onChange={e => patch(row, { batchId: e.target.value })}>
                    {batches.map(l => <option key={l.batchId} value={l.batchId}>
                      {l.batchNumber} · còn {left.get(l.batchId)}{l.expirationDate !== "9999-12-31" && " · HSD " + dateLabel(l.expirationDate)}
                    </option>)}
                  </select>
                : <input className={field + " min-w-0 bg-slate-50"} aria-label={"Lô xuất " + (i+1)}
                    readOnly value={current?.batchNumber ?? ""} placeholder="Chọn thuốc hoặc dụng cụ bên dưới"/>}
            </label>)}
        </div>
        <label className={label}>Ngày xuất *<input type="date" required max={clinicDate()} className={field}
          value={date} onChange={e => { setDate(e.target.value); setError(""); }}/></label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-slate-50"><tr>
            {["Tên thuốc / dụng cụ", "SL có sẵn", "SL xuất", "Đơn vị", "Đơn giá", "Thành tiền", "Hạn sử dụng"].map(h =>
              <th key={h} className={cell + " whitespace-nowrap"}>{h}</th>)}
            <th><span className="sr-only">Xóa</span></th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {!rows.length && !groups.length && <tr><td colSpan={8} className="py-6 text-center text-slate-500">
              <PackageOpen size={26} className="mx-auto mb-2 text-slate-400"/>
              Chưa có thuốc hoặc dụng cụ chờ xuất
            </td></tr>}
            {groups.map(({ rx, entries, selected }) => <Fragment key={rx.id}><tr><td colSpan={8}>
              <label className="flex cursor-pointer items-center gap-2 bg-teal-50/70 px-3 py-2 font-medium text-teal-900">
                <input type="checkbox" className="size-4 accent-teal-700" checked={selected}
                  onChange={() => {
                    const next = new Set(omitted);
                    if (selected) next.add(rx.id); else next.delete(rx.id);
                    setOmitted(next);
                    setError("");
                  }}/>
                Đơn ngày {dateLabel(rx.header?.date ?? day(rx.createdAt))} · {rx.doctorName || rx.requestedDoctorName || rx.diagnosis}
                {rx.lines.some(line => !line.inventoryItemId) && <span className="text-xs">Chỉ xuất thuốc trong kho</span>}
              </label>
            </td></tr>
              {entries.map(entry => <Fragment key={entry.id}>
                {entry.parts.map(({lot, quantity}) => <tr key={lot.batchId}>
                  <td className={cell}><span className="font-medium">{entry.name}</span>
                    <p className="text-xs text-slate-500">Lô {lot.batchNumber}</p></td>
                  <td className={cell}>{lot.available}</td>
                  <td className={cell}>{quantity}</td>
                  <td className={cell}>{lot.unit}</td>
                  <td className={cell}>{money(lot.unitCost)}</td>
                  <td className={cell + " font-medium"}>{money(lot.unitCost * quantity)}</td>
                  <td className={cell}>{dateLabel(lot.expirationDate)}</td><td/>
                </tr>)}
                {(!selected || entry.missing > 0) && <tr><td colSpan={8} className={cell + (selected ? " text-red-700" : " text-slate-500")}>
                  {entry.name} × {entry.quantity} {entry.unit} · {selected ? "Thiếu " + entry.missing + " " + entry.unit : "Không xuất lần này"}
                </td></tr>}
              </Fragment>)}
            </Fragment>)}
            {selections.map(({row, current, choices, items}, i) => {
              const subject = row.medicine ? "thuốc" : "dụng cụ";
              const limit = left.get(row.batchId) ?? 0;
              return <tr key={row.key}>
                <td className={cell}>
                  <select className={field + " min-w-44"} aria-label={"Tên " + subject + " " + (i+1)} required
                    value={current?.itemId ?? ""} onChange={e => patch(row, {
                      batchId: choices.find(l => l.itemId === e.target.value)?.batchId ?? ""
                    })}>
                    <option value="">{items.length ? "Chọn " + subject : "Không còn " + subject + " khả dụng"}</option>
                    {items.map(item => <option key={item.itemId} value={item.itemId}>{item.itemName}</option>)}
                  </select>
                  {row.medicine && <span className="text-xs text-slate-500">Bán trực tiếp</span>}
                </td>
                <td className={cell + " font-medium text-teal-800"}>{current ? limit : "—"}</td>
                <td className={cell}>
                  <input className={field + " w-20"} aria-label={"SL xuất " + (i+1)} type="number" min={1}
                    max={current ? limit : undefined} value={row.quantity} required onChange={e => patch(row, {quantity:e.target.value})}/>
                </td>
                <td className={cell}>{current?.unit ?? "—"}</td>
                <td className={cell + " whitespace-nowrap"}>{current ? money(current.unitCost) : "—"}</td>
                <td className={cell + " whitespace-nowrap font-medium"}>{money((current?.unitCost ?? 0)*Number(row.quantity))}</td>
                <td className={cell}>{current ? dateLabel(current.expirationDate) : "—"}</td>
                <td className="pr-2"><button type="button" aria-label={"Xóa dòng " + (i+1)}
                  className="cursor-pointer rounded-md p-2 text-red-600 hover:bg-red-50"
                  onClick={() => { setRows(rows.filter(r => r !== row)); setError(""); }}><Trash2 size={16}/></button></td>
              </tr>;
            })}
          </tbody>
          <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold"><tr>
            <td className={cell} colSpan={5}>Tổng cộng</td>
            <td colSpan={3} className={cell + " text-teal-800"}>{money(total)}</td>
          </tr></tfoot>
        </table>
      </div>
      <div className="flex flex-wrap items-start gap-3 p-4">
        <details className="min-w-44 flex-1 text-sm">
          <summary className="cursor-pointer py-2 font-medium text-teal-800">Ghi chú và hình ảnh</summary>
          <div className="flex flex-wrap gap-4 pt-2">
            <label className={label + " flex-1"}>Ghi chú<textarea name="note" className={field} maxLength={1000} rows={3}
              value={note} onChange={e => setNote(e.target.value)} placeholder="Ghi chú"/></label>
            <PostingImage image={image} reading={reading} setReading={setReading} setImage={setImage} setError={setError}/>
          </div>
        </details>
        {error && <p role="alert" className="py-2 text-sm text-red-700">{error}</p>}
        {shortage && <p className="py-2 text-sm text-red-700">Không đủ tồn kho cho đơn đã chọn.</p>}
        <button type="submit" className="ui-button-primary min-w-36" disabled={busy || reading || shortage || !lines.length}>
          <PackageMinus size={17}/>Xuất kho
        </button>
      </div>
    </fieldset>
    {confirm && <ConfirmDialog isOpen title="Xác nhận xuất kho" confirmLabel="Xác nhận" isDestructive={false}
      description={patient.fullName + " · " + lines.map(line => {
        const lot = byId.get(line.batchId!)!;
        return lot.itemName + " × " + line.quantity + " " + lot.unit;
      }).join(", ") + ". Tổng cộng " + money(total) + "."}
      isLoading={busy} onClose={() => { if (!busy) setConfirm(false); }} onConfirm={post}/>}
  </form>;
}
