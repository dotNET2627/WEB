"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useAuth } from "@/hooks/useAuth";
import { clinicDate, formatVND } from "@/lib/format";
import { inventoryService } from "@/services/inventory-service";
import { patientService } from "@/services/patient-service";
import { stockDocumentsService as stock, type StockPosting, type Supplier } from "@/services/stock-documents-service";
import type { InventoryItem, InventoryBatch } from "@/types/inventory";
import { errorMessage, field } from "./stock-controls";

export const money = formatVND;
export const day = (raw: string) => raw ? clinicDate(new Date(raw)) : "";
export const dateLabel = (s: string) => s && s !== "9999-12-31" ? s.split("-").reverse().join("/") : "—";
export const lot = (d: StockPosting) => d.externalReference || (d.kind === "Receipt" ? d.lines[0]?.batchNumber : null) || d.number;
export const status = (d: StockPosting) =>
  d.status === "Cancelled"
    ? "Đã hủy"
    : d.paid == null
      ? "Đã ghi sổ"
      : d.paid
        ? "Đã thanh toán"
        : "Chưa thanh toán";
const label = "flex min-w-0 flex-col gap-1.5 text-sm font-medium text-slate-800";
const cell = "px-2 py-3 text-left text-sm";
type Actions = { onClose: () => void; onSaved: () => void };

export function Footer({ busy, onClose, error }: { busy: boolean; onClose: () => void; error: string }) {
  return <div className="flex w-full flex-col items-center gap-2">
    {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
    <div className="flex gap-3">
      <button form="inventory-editor" type="submit" className="ui-button-primary min-w-28" disabled={busy}>{busy ? "Đang lưu..." : "Lưu"}</button>
      <button type="button" className="ui-button min-w-28" disabled={busy} onClick={onClose}>Đóng</button>
    </div>
  </div>;
}

export function ItemDialog({ item, categories, companies, onClose, onSaved }: Actions & {
  item?: InventoryItem; categories: string[]; companies: string[];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const values = new FormData(e.currentTarget);
    const text = (key: string) => String(values.get(key) ?? "").trim();
    const input = { name: text("name"), category: text("category"), unit: text("unit"), company: text("company"),
      minimumStock: Number(text("minimum")), description: text("description") };
    if (!input.name || !input.category || !input.unit || !text("code")) return setError("Điền mã, tên, loại và đơn vị.");
    setBusy(true);
    try {
      if (item) await inventoryService.updateItem(item.id, { ...input, isActive: values.has("active") });
      else await inventoryService.createItem({ ...input, code: text("code") });
      onSaved();
    } catch (err) { setError(errorMessage(err, "Không lưu được vật tư.")); }
    finally { setBusy(false); }
  }
  return <Drawer isOpen title={item ? "Chỉnh sửa vật tư" : "Thêm vật tư"} onClose={() => !busy && onClose()}
    footer={<Footer busy={busy} onClose={onClose} error={error}/>}>
    <form id="inventory-editor" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <label className={label}>Mã vật tư *<input className={field} required readOnly={!!item} name="code" maxLength={50} defaultValue={item?.code}/></label>
      <label className={label}>Tên vật tư *<input className={field} required name="name" maxLength={200} defaultValue={item?.name}/></label>
      <label className={label}>Loại *<input className={field} required name="category" list="item-categories" maxLength={100} defaultValue={item?.category}/></label>
      <datalist id="item-categories">{[...new Set(["Dụng cụ", "Vật liệu", ...categories])].map(c => <option key={c}>{c}</option>)}</datalist>
      <label className={label}>Đơn vị *<input className={field} required name="unit" maxLength={50} defaultValue={item?.unit}/></label>
      <label className={label}>Nhà cung cấp<input className={field} name="company" list="item-companies" maxLength={200} placeholder="Chọn hoặc nhập nhà cung cấp" defaultValue={item?.company ?? ""}/></label>
      <datalist id="item-companies">{companies.map(c => <option key={c}>{c}</option>)}</datalist>
      <label className={label}>Tồn tối thiểu<input className={field} name="minimum" type="number" min={0} max={2147483647} required defaultValue={item?.minimumStock ?? 0}/></label>
      <label className={label + " sm:col-span-2"}>Mô tả<textarea className={field} name="description" rows={3} defaultValue={item?.description ?? ""}/></label>
      {item && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={item.isActive} className="size-4 accent-teal-700"/>Kích hoạt</label>}
    </form>
  </Drawer>;
}

const newLine = () => ({ id: crypto.randomUUID(), itemId: "", quantity: "", price: "", expiry: "", batchId: "" });
type Line = ReturnType<typeof newLine>;

type BatchState = InventoryBatch[] | "loading" | "error";

export function PostingDialog({ receipt, items, onClose, onSaved }: Actions & { receipt: boolean; items: InventoryItem[] }) {
  const { hasPermission } = useAuth();
  const [lines, setLines] = useState(() => [newLine()]);
  const [date, setDate] = useState(() => clinicDate());
  const [disposal, setDisposal] = useState(false);
  const [patientId, setPatientId] = useState("");
  const [image, setImage] = useState("");
  const [reading, setReading] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [batchesByItem, setBatchesByItem] = useState<Record<string, BatchState>>({});
  const total = lines.reduce((sum, l) => sum + Number(l.quantity) * Number(l.price), 0);
  const update = (line: Line, patch: Partial<Line>) => setLines(prev => prev.map(l => l.id === line.id ? { ...l, ...patch } : l));
  const batchesOf = (line: Line) => batchesByItem[line.itemId];
  const validBatches = (line: Line) => {
    const state = batchesOf(line);
    return Array.isArray(state) ? state.filter(b => disposal || !b.isExpired) : [];
  };
  const selectedBatch = (line: Line) => {
    const state = batchesOf(line);
    if (!Array.isArray(state)) return undefined;
    if (line.batchId) return state.find(b => b.id === line.batchId);
    const valid = state.filter(b => disposal || !b.isExpired);
    return valid.length === 1 ? valid[0] : undefined;
  };

  useEffect(() => {
    if (!receipt) return;
    const controller = new AbortController();
    stock.suppliers("", 1, true, controller.signal)
      .then(page => { if (!controller.signal.aborted) setSuppliers(page.items); })
      .catch(() => { if (!controller.signal.aborted) setSuppliers([]); });
    return () => controller.abort();
  }, [receipt]);

  useEffect(() => {
    if (receipt) return;
    const pending = new Set(lines.map(l => l.itemId).filter(id => id && batchesByItem[id] === undefined));
    for (const id of pending) {
      setBatchesByItem(prev => ({ ...prev, [id]: "loading" }));
      inventoryService.listBatches(id).then(list => {
        setBatchesByItem(prev => ({ ...prev, [id]: list.filter(b => b.quantityOnHand > 0) }));
      }).catch(() => setBatchesByItem(prev => ({ ...prev, [id]: "error" })));
    }
  }, [lines, receipt, batchesByItem]);

  useEffect(() => {
    if (receipt) return;
    setLines(prev => {
      const next = prev.map(line => {
        const state = batchesByItem[line.itemId];
        if (!Array.isArray(state) || line.batchId) return line;
        const valid = state.filter(b => disposal || !b.isExpired);
        return valid.length === 1 ? { ...line, batchId: valid[0].id } : line;
      });
      return next.some((line, i) => line !== prev[i]) ? next : prev;
    });
  }, [batchesByItem, disposal, lines, receipt]);

  const availableItems = receipt ? items : items.filter(item => item.totalQuantityOnHand > 0);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || reading) return;
    const values = new FormData(e.currentTarget);
    const note = String(values.get("note") ?? "").trim();
    const today = clinicDate();
    let externalReference = "";
    if (!date || date === "0001-01-01" || date > today)
      return setError(receipt ? "Ngày nhập không hợp lệ." : "Ngày xuất không hợp lệ.");
    if (!lines.length || lines.length > 50)
      return setError("Mỗi phiếu phải có từ 1 đến 50 dòng vật tư.");
    if (note.length > 1000) return setError("Ghi chú tối đa 1000 ký tự.");
    if (receipt) {
      externalReference = String(values.get("reference") ?? "").trim();
      if (!externalReference) return setError("Vui lòng nhập mã lô.");
      if (externalReference.length > 100) return setError("Mã lô tối đa 100 ký tự.");
      const selectedItems = new Set<string>();
      for (const [index, line] of lines.entries()) {
        const row = index + 1;
        if (!line.itemId) return setError(`Chọn vật tư cho dòng ${row}.`);
        if (selectedItems.has(line.itemId))
          return setError("Mỗi vật tư chỉ nhập một lần trong phiếu nhập. Gộp số lượng vào dòng đã chọn.");
        selectedItems.add(line.itemId);
        const quantity = Number(line.quantity);
        if (line.quantity.trim() === "" || !Number.isInteger(quantity) || quantity < 1 || quantity > 2147483647)
          return setError(`Số lượng dòng ${row} phải là số nguyên từ 1 đến 2.147.483.647.`);
        const price = Number(line.price);
        if (line.price.trim() === "" || !Number.isFinite(price) || price < 0 || price > 1000000000000)
          return setError(`Đơn giá dòng ${row} phải là số từ 0 đến 1.000.000.000.000.`);
        if (line.expiry && (line.expiry === "0001-01-01" || !/^\d{4}-\d{2}-\d{2}$/.test(line.expiry)))
          return setError(`Hạn sử dụng dòng ${row} không hợp lệ.`);
        if (line.expiry && line.expiry < today)
          return setError(`Hạn sử dụng dòng ${row} đã hết hạn.`);
      }
      const paid = values.get("paid");
      if (paid !== "yes" && paid !== "no") return setError("Chọn trạng thái thanh toán.");
    } else {
      if (disposal && !note) return setError("Ghi lý do xuất hủy.");
      for (const [index, line] of lines.entries()) {
        const row = index + 1;
        if (!line.itemId) return setError(`Chọn vật tư cho dòng ${row}.`);
        const quantity = Number(line.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 2147483647)
          return setError(`Số lượng dòng ${row} phải là số nguyên từ 1 đến 2.147.483.647.`);
      }
      const chosen = lines.map(selectedBatch);
      const missing = chosen.findIndex(batch => !batch);
      if (missing >= 0) return setError(`Chọn lô xuất cho dòng ${missing + 1}.`);
      for (const [index, line] of lines.entries()) {
        const batch = chosen[index]!;
        if (!disposal && batch.isExpired) return setError(`Lô ${batch.batchNumber} đã hết hạn.`);
        if (Number(line.quantity) > batch.quantityOnHand)
          return setError(`Lô ${batch.batchNumber} chỉ còn ${batch.quantityOnHand}.`);
      }
      if (new Set(lines.map(l => `${l.itemId}|${selectedBatch(l)!.id}`)).size !== lines.length)
        return setError("Gộp số lượng của các dòng trùng vật tư và lô xuất.");
      const numbers = [...new Set(chosen.map(batch => batch!.batchNumber))];
      const joined = numbers.join(", ");
      externalReference = joined.length <= 100 ? joined : `${numbers.length} lô`;
    }
    const common = { requestId, postingDate: date, externalReference, note };
    setError("");
    setBusy(true);
    try {
      if (receipt) {
        await stock.receipt({ ...common, paid: values.get("paid") === "yes", imageDataUrl: image || undefined,
          supplierId: supplierId || undefined,
          lines: lines.map(l => ({ itemId: l.itemId, batchNumber: externalReference, quantity: Number(l.quantity),
            unitCost: Number(l.price), expirationDate: l.expiry || "9999-12-31" })) });
      } else {
        await stock.issue({ ...common, purpose: disposal ? "Disposal" : "Procedure", note: note || "Xuất sử dụng",
          patientId: !disposal && patientId ? patientId : undefined,
          lines: lines.map(l => ({ itemId: l.itemId, quantity: Number(l.quantity), batchId: selectedBatch(l)!.id })) });
      }
      onSaved();
    } catch (err) { setError(errorMessage(err, "Không lưu được phiếu kho.")); }
    finally { setBusy(false); }
  }

  return <Drawer isOpen width="full" title={receipt ? "Nhập dụng cụ" : "Xuất kho"} onClose={() => !busy && onClose()}
    footer={availableItems.length ? <Footer busy={busy || reading} error={error} onClose={onClose}/> : undefined}>
    {!availableItems.length ? <p>{receipt ? "Chưa có vật tư đang hoạt động." : "Chưa có vật tư nào còn tồn kho khả dụng."} <Link className="text-teal-800 underline" href="/dental/inventory/items">Mở danh sách vật tư</Link></p> :
    <form id="inventory-editor" className="space-y-5" noValidate onSubmit={submit}>
      <div className="grid items-start gap-4 md:grid-cols-3">
        {receipt ? (
          <label className={label}>Lô nhập *<input name="reference" required maxLength={100} autoComplete="off" spellCheck={false} className={field} placeholder="Lô nhập"/></label>
        ) : (
          <div className={label + " min-w-0"}>
            <span>Lô xuất *</span>
            <div className="space-y-1.5">
              {lines.map((line, i) => {
                const state = batchesOf(line);
                const valid = validBatches(line);
                const aria = `Lô xuất ${i + 1}`;
                const prefix = lines.length > 1
                  ? <span className="w-14 shrink-0 text-xs font-medium text-slate-500">Dòng {i + 1}</span>
                  : null;
                if (!line.itemId) return (
                  <div key={line.id} className="flex items-center gap-2">
                    {prefix}
                    <input className={field + " min-w-0 bg-slate-50"} aria-label={aria} readOnly value="" placeholder="Chọn vật tư bên dưới"/>
                  </div>
                );
                if (state === "error") return (
                  <div key={line.id} className="flex items-center gap-2">
                    {prefix}
                    <p role="alert" className="text-xs font-normal text-red-700">Không tải được lô của vật tư. Thử chọn lại vật tư.</p>
                  </div>
                );
                if (!Array.isArray(state)) return (
                  <div key={line.id} className="flex items-center gap-2">
                    {prefix}
                    <input className={field + " min-w-0 bg-slate-50"} aria-label={aria} readOnly value="" placeholder="Đang tải lô…"/>
                  </div>
                );
                if (!valid.length) return (
                  <div key={line.id} className="flex items-center gap-2">
                    {prefix}
                    <input className={field + " min-w-0 bg-slate-50"} aria-label={aria} readOnly value=""
                      placeholder={disposal ? "Chưa có lô" : "Chưa có lô còn hạn"}/>
                  </div>
                );
                if (valid.length === 1) return (
                  <div key={line.id} className="flex items-center gap-2">
                    {prefix}
                    <input className={field + " min-w-0 bg-slate-50"} aria-label={aria} readOnly
                      value={`${valid[0].batchNumber} · còn ${valid[0].quantityOnHand} · HSD ${dateLabel(valid[0].expirationDate)}`}/>
                  </div>
                );
                return (
                  <div key={line.id} className="flex items-center gap-2">
                    {prefix}
                    <select className={field + " min-w-0"} aria-label={aria} required value={line.batchId}
                      onChange={e => update(line, { batchId: e.target.value })}>
                      <option value="">Chọn lô</option>
                      {valid.map(batch => <option key={batch.id} value={batch.id}>
                        {batch.batchNumber} · còn {batch.quantityOnHand} · HSD {dateLabel(batch.expirationDate)}
                      </option>)}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <label className={label}>{receipt ? "Ngày nhập" : "Ngày xuất"} *<input type="date" required max={clinicDate()} value={date} onChange={e => setDate(e.target.value)} className={field}/></label>
        {receipt ? <label className={label}>Trạng thái *<select required name="paid" className={field}>
          <option value="yes">Đã thanh toán</option><option value="no">Chưa thanh toán</option></select></label> :
          <label className={label}>Mục đích xuất *<select className={field} value={disposal ? "discard" : "use"}
            onChange={e => {
              const nextDisposal = e.target.value === "discard";
              setDisposal(nextDisposal);
              setPatientId("");
              setLines(prev => prev.map(l => {
                const state = batchesByItem[l.itemId];
                const batch = Array.isArray(state) ? state.find(b => b.id === l.batchId) : undefined;
                return !nextDisposal && batch?.isExpired ? { ...l, batchId: "" } : l;
              }));
              setError("");
            }}>
            <option value="use">Xuất sử dụng</option><option value="discard">Xuất hủy</option></select></label>}
        {receipt && (
          <label className={label + " md:col-span-3"}>Nhà cung cấp
            <select className={field} aria-label="Nhà cung cấp" value={supplierId} onChange={e => setSupplierId(e.target.value)}>
              <option value="">Không có nhà cung cấp</option>
              {suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
            <span className="text-xs font-normal text-slate-500">Để trống nếu chưa có nhà cung cấp. Quản lý tại Kho vật tư → Nhà cung cấp.</span>
          </label>
        )}
        {!receipt && !disposal && hasPermission("patients.read") &&
          <div className={label + " md:col-span-2"}>Bệnh nhân
            <SearchableSelect value={patientId} onChange={setPatientId} placeholder="Tìm tên hoặc mã bệnh nhân..." minSearchLength={1}
              getOptionLabel={o => o.label} getOptionKey={o => o.value}
              searchFn={async search => (await patientService.getPatients({ page: 1, pageSize: 20, search })).items
                .map(p => ({ value: p.id, label: [p.patientCode, p.fullName].filter(Boolean).join(" · ") }))}/>
          </div>}
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Danh sách dụng cụ</h3>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[790px] text-sm">
            <thead className="bg-slate-50"><tr>
              <th className={cell + " w-[30%]"}>Tên dụng cụ</th><th className={cell + " w-28"}>Số lượng</th><th className={cell}>Đơn vị</th>
              {receipt ? <><th className={cell + " w-40"}>Đơn giá</th><th className={cell}>Thành tiền</th><th className={cell}>Hạn sử dụng</th></> :
                <th className={cell}>Tồn khả dụng</th>}
              <th className="w-12"><span className="sr-only">Xóa</span></th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">{lines.map((line, i) => {
              const item = items.find(v => v.id === line.itemId);
              const batch = selectedBatch(line);
              const batchState = batchesOf(line);
              const usedByOtherLines = new Set(lines.filter(other => other.id !== line.id).map(other => other.itemId));
              return <tr key={line.id}>
                <td className={cell}><select aria-label={`Tên dụng cụ ${i+1}`} className={field + " max-w-80"} value={line.itemId} required
                  onChange={e => update(line, { itemId: e.target.value, batchId: "" })}>
                  <option value="">Chọn tên dụng cụ</option>{availableItems.map(it => <option key={it.id} value={it.id}
                    disabled={receipt && usedByOtherLines.has(it.id)}>{it.name}</option>)}
                </select></td>
                <td className={cell}><input aria-label={`Số lượng ${i+1}`} type="number" step={1} inputMode="numeric" min={1} max={receipt ? 2147483647 : batch?.quantityOnHand} required placeholder="0" className={field} value={line.quantity} onChange={e => update(line, { quantity: e.target.value })}/></td>
                <td className={cell}>{item?.unit ?? "—"}</td>
                {receipt ? <>
                  <td className={cell}><input aria-label={`Đơn giá ${i+1}`} type="number" step="any" required min={0} max={1000000000000} placeholder="0" className={field} value={line.price} onChange={e => update(line, { price: e.target.value })}/></td>
                  <td className={cell + " whitespace-nowrap tabular-nums"}>{money(Number(line.price) * Number(line.quantity))}</td>
                  <td className={cell}><input aria-label={`Hạn sử dụng ${i+1}`} type="date" min={clinicDate()} title="Để trống nếu không có hạn sử dụng" className={field} value={line.expiry} onChange={e => update(line, { expiry: e.target.value })}/></td>
                </> : <td className={cell}>{!item ? "—" : batch ? (
                  <div className="whitespace-nowrap">
                    <span className="font-medium tabular-nums">{batch.quantityOnHand} {item.unit}</span>
                    <p className="text-xs font-normal text-slate-500">HSD {dateLabel(batch.expirationDate)}</p>
                  </div>
                ) : batchState === "error" ? <span className="text-xs text-red-700">Lỗi tải lô</span>
                  : !Array.isArray(batchState) ? <span className="text-xs text-slate-500">Đang tải lô…</span>
                  : !validBatches(line).length ? <span className="text-xs text-slate-500">Chưa có lô</span>
                  : <span className="text-xs text-slate-500">Chọn lô ở trên</span>}</td>}
                <td className="px-2"><button type="button" aria-label={`Xóa dòng ${i+1}`} className="cursor-pointer rounded-md p-2 text-red-600 hover:bg-red-50"
                  onClick={() => setLines(lines.length === 1 ? [newLine()] : lines.filter(l => l.id !== line.id))}><Trash2 size={16}/></button></td>
              </tr>;
            })}</tbody>
            {receipt && <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold"><tr>
              <td className={cell} colSpan={4}>Tổng cộng</td><td className={cell + " whitespace-nowrap text-teal-800"} colSpan={3}>{money(total)}</td>
            </tr></tfoot>}
          </table>
        </div>
        <button type="button" disabled={lines.length >= 50} className="ui-button w-full border-dashed text-teal-800" onClick={() => setLines([...lines, newLine()])}><Plus size={16}/>Thêm dụng cụ</button>
      </div>

      {receipt && <PostingImage image={image} reading={reading} setImage={setImage} setReading={setReading} setError={setError}/>}
      <label className={label}>{disposal ? "Lý do xuất hủy *" : "Ghi chú"}<textarea name="note" className={field} required={disposal} rows={3} maxLength={1000} placeholder="Ghi chú"/></label>
    </form>}
  </Drawer>;
}

export function PostingImage({ image, reading, setImage, setReading, setError }: {
  image: string; reading: boolean; setImage: (data: string) => void;
  setReading: (value: boolean) => void; setError: (message: string) => void;
}) {
  async function readImage(file?: File) {
    if (!file) return;
    if (!["image/png", "image/jpeg"].includes(file.type) || file.size < 8 || file.size > 2 * 1024 * 1024) {
      setError("Chọn ảnh PNG hoặc JPEG hợp lệ, tối đa 2 MB.");
      return;
    }
    setError("");
    setReading(true);
    try {
      const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
      const png = file.type === "image/png" && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => head[index] === byte);
      const jpeg = file.type === "image/jpeg" && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!png && !jpeg) {
        setError("Ảnh phải là tệp PNG hoặc JPEG hợp lệ.");
        return;
      }
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      setImage(data);
    } catch {
      setError("Không đọc được ảnh.");
    } finally {
      setReading(false);
    }
  }
  return (
      <div className={label}>
        Hình ảnh
        <div className="flex items-center gap-3">
          {image && <div className="relative">
            <Image src={image} width={96} height={96} unoptimized alt="Ảnh phiếu kho" className="size-24 rounded-lg border border-slate-200 object-contain"/>
            <button type="button" className="absolute right-0 top-0 rounded-full bg-white p-1 shadow" aria-label="Bỏ ảnh" onClick={() => setImage("")}><X size={16}/></button>
          </div>}
          <label className="flex size-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50 hover:bg-teal-50 focus-within:ring-2 focus-within:ring-teal-700">
            <Plus size={18}/>{image ? "Đổi hình" : "Tải hình"}
            <input className="sr-only" type="file" accept="image/png,image/jpeg" disabled={reading} onChange={e => { void readImage(e.target.files?.[0]); e.target.value = ""; }}/>
          </label>
        </div>
      </div>
  );
}

export function DocumentDetail({ doc, onClose, onChanged }: { doc: StockPosting; onClose: () => void; onChanged?: () => void }) {
  const { hasPermission } = useAuth();
  const canEditReceipt = doc.kind === "Receipt" && doc.status === "Posted" && hasPermission("inventory.import");
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [editPaid, setEditPaid] = useState(doc.paid !== false);
  const [editDate, setEditDate] = useState(doc.postingDate ?? day(doc.createdAt));
  const [editNote, setEditNote] = useState(doc.note ?? "");
  const [editLines, setEditLines] = useState(() =>
    doc.lines.map(l => ({ batchId: l.batchId, itemName: l.itemName, batchNumber: l.batchNumber, unit: l.unit, quantity: String(l.quantity), unitCost: String(l.unitCost) }))
  );

  useEffect(() => {
    if (doc.kind !== "Receipt" && doc.kind !== "Issue") return;
    const controller = new AbortController();
    stock.get(doc.id, controller.signal).then(d => setImage(d.imageDataUrl ?? "")).catch(() => {
      if (!controller.signal.aborted) setError("Không tải được ảnh phiếu kho.");
    });
    return () => controller.abort();
  }, [doc]);

  async function saveReceiptEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setError("");
    const parsedLines = editLines.map(l => ({
      batchId: l.batchId,
      quantity: Number(l.quantity),
      unitCost: Number(l.unitCost),
    }));
    if (parsedLines.some(l => !Number.isInteger(l.quantity) || l.quantity < 1 || !Number.isFinite(l.unitCost) || l.unitCost < 0)) {
      setError("Kiểm tra số lượng (>= 1) và đơn giá (>= 0).");
      return;
    }
    setBusy(true);
    try {
      await stock.updateReceipt(doc.id, {
        postingDate: editDate || undefined,
        paid: editPaid,
        note: editNote.trim(),
        lines: parsedLines,
      });
      setEditing(false);
      onChanged?.();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Không thể cập nhật phiếu nhập kho."));
    } finally {
      setBusy(false);
    }
  }

  async function confirmCancelReceipt() {
    if (busy) return;
    if (!cancelReason.trim()) {
      setError("Vui lòng nhập lý do hủy phiếu nhập kho.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await stock.cancelReceipt(doc.id, cancelReason.trim());
      onChanged?.();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Không thể hủy phiếu nhập kho."));
    } finally {
      setBusy(false);
    }
  }

  return <Drawer isOpen width="wide" onClose={() => !busy && onClose()} title={(doc.kind === "Receipt" ? "Phiếu nhập · " : "Phiếu xuất · ") + lot(doc)}
    description={[dateLabel(doc.postingDate ?? day(doc.createdAt)), doc.kind === "Receipt" ? status(doc) : doc.patientName].filter(Boolean).join(" · ")}>
    <div className="space-y-4 text-sm">
      {doc.status === "Cancelled" && doc.closeReason && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          Phiếu đã hủy · Lý do: {doc.closeReason}
        </div>
      )}

      {editing ? (
        <form onSubmit={saveReceiptEdit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className={label}>Ngày nhập
              <input type="date" max={clinicDate()} value={editDate} onChange={e => setEditDate(e.target.value)} className={field} required />
            </label>
            <label className={label}>Trạng thái thanh toán
              <select value={editPaid ? "yes" : "no"} onChange={e => setEditPaid(e.target.value === "yes")} className={field}>
                <option value="yes">Đã thanh toán</option>
                <option value="no">Chưa thanh toán</option>
              </select>
            </label>
          </div>
          <div className="overflow-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[520px] text-left">
              <thead className="bg-slate-50"><tr>{["Tên", "Lô", "Số lượng", "Đơn giá", "Thành tiền"].map(s => <th key={s} className={cell}>{s}</th>)}</tr></thead>
              <tbody>{editLines.map((l, idx) => (
                <tr key={l.batchId} className="border-b border-slate-200">
                  <td className={cell}>{l.itemName}</td>
                  <td className={cell}>{l.batchNumber}</td>
                  <td className={cell}>
                    <input type="number" min={1} step={1} className={field + " w-24"} value={l.quantity}
                      onChange={e => setEditLines(prev => prev.map((row, i) => i === idx ? { ...row, quantity: e.target.value } : row))} />
                  </td>
                  <td className={cell}>
                    <input type="number" min={0} step="any" className={field + " w-32"} value={l.unitCost}
                      onChange={e => setEditLines(prev => prev.map((row, i) => i === idx ? { ...row, unitCost: e.target.value } : row))} />
                  </td>
                  <td className={cell + " whitespace-nowrap tabular-nums"}>{money(Number(l.quantity) * Number(l.unitCost))}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className="text-right font-semibold text-teal-800">
            Tổng cộng mới: {money(editLines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitCost), 0))}
          </p>
          <label className={label}>Ghi chú
            <textarea rows={2} maxLength={1000} value={editNote} onChange={e => setEditNote(e.target.value)} className={field} />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy} onClick={() => setEditing(false)} className="ui-button">Hủy sửa</button>
            <button type="submit" disabled={busy} className="ui-button-primary">{busy ? "Đang lưu..." : "Lưu & đồng bộ phiếu chi"}</button>
          </div>
        </form>
      ) : (
        <>
          <div className="overflow-auto">
            <table className="w-full min-w-[540px] text-left">
              <thead className="bg-slate-50"><tr>{["Tên", "Lô nhập", "Số lượng", "Đơn giá", "Thành tiền", "Hạn dùng"].map(s => <th key={s} className={cell}>{s}</th>)}</tr></thead>
              <tbody>{doc.lines.map((l,i) => <tr key={i} className="border-b border-slate-200">
                <td className={cell}>{l.itemName}</td><td className={cell}>{l.batchNumber}</td><td className={cell}>{l.quantity} {l.unit}</td>
                <td className={cell}>{money(l.unitCost)}</td><td className={cell}>{money(l.unitCost * l.quantity)}</td><td className={cell}>{dateLabel(l.expirationDate)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <p className="text-right font-semibold text-teal-800">Tổng cộng {money(doc.lines.reduce((s,l) => s + l.quantity * l.unitCost, 0))}</p>
          {doc.note && <p className="whitespace-pre-wrap break-words">{doc.note}</p>}

          {doc.kind === "Receipt" && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <span className="text-slate-600">
                Giá trị phiếu nhập kho được đồng bộ tự động vào hệ thống phiếu chi.
              </span>
              {hasPermission("expenses.read") && (
                <Link href="/dental/expenses" className="font-semibold text-teal-800 underline">
                  Xem phiếu chi →
                </Link>
              )}
            </div>
          )}

          {canEditReceipt && !cancelling && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-3">
              <button type="button" onClick={() => { setError(""); setEditing(true); }} className="ui-button">
                Chỉnh sửa phiếu nhập
              </button>
              <button type="button" onClick={() => { setError(""); setCancelling(true); }}
                className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100">
                Hủy phiếu nhập
              </button>
            </div>
          )}

          {cancelling && (
            <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/50 p-3">
              <label className={label}>Lý do hủy phiếu nhập *
                <textarea rows={2} maxLength={1000} value={cancelReason} onChange={e => setCancelReason(e.target.value)}
                  placeholder="Nhập lý do hủy phiếu nhập kho..." className={field} />
              </label>
              <p className="text-xs text-rose-700">
                Hủy phiếu nhập sẽ trừ lại tồn kho các lô tương ứng và tự động hủy phiếu chi liên kết.
              </p>
              <div className="flex justify-end gap-2">
                <button type="button" disabled={busy} onClick={() => setCancelling(false)} className="ui-button">Đóng</button>
                <button type="button" disabled={busy} onClick={() => void confirmCancelReceipt()}
                  className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
                  {busy ? "Đang hủy..." : "Xác nhận hủy phiếu nhập"}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {image && !editing && <Image unoptimized alt={doc.kind === "Receipt" ? "Ảnh phiếu nhập" : "Ảnh phiếu xuất"} src={image} width={750} height={500} className="h-auto w-full rounded-lg"/>}
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
    </div>
  </Drawer>;
}
