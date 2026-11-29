"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { inventoryService } from "@/services/inventory-service";
import { stockDocumentsService, type StockDocumentKind, type StockIssuePurpose, type StockPosting, type Supplier, type TransferDestination } from "@/services/stock-documents-service";
import type { InventoryBatch, InventoryItem } from "@/types/inventory";
import { button, errorMessage, field, primary, stockPanel } from "./stock-controls";

const titles: Record<StockDocumentKind, string> = {
  Receipt: "Lập phiếu nhập kho", Count: "Lập phiếu kiểm kê", Transfer: "Xuất điều chuyển", Issue: "Lập phiếu xuất kho"
};

function newLine(key: number) {
  return { key, itemId: "", batchId: "", expected: 0, batchNumber: "", expirationDate: "", quantity: "", unitCost: "0" };
}

export function StockPostingForm({ kind, onClose, onPosted }: {
  kind: StockDocumentKind;
  onClose: () => void;
  onPosted: (doc: StockPosting) => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [lines, setLines] = useState(() => [newLine(1)]);
  const nextKey = useRef(2);
  const [items, setItems] = useState<InventoryItem[]>();
  const [destinations, setDestinations] = useState<TransferDestination[]>();
  const [supplier, setSupplier] = useState<Supplier>();
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [lookupVersion, setLookupVersion] = useState(0);
  const [purpose, setPurpose] = useState<StockIssuePurpose>("Procedure");
  const disposing = kind === "Issue" && purpose === "Disposal";
  const availableItems = kind === "Count" || disposing ? items : items?.filter((item) => item.isActive);

  useEffect(() => {
    const controller = new AbortController();
    const destinationsRequest = kind === "Transfer" ? stockDocumentsService.destinations(controller.signal) : Promise.resolve([]);
    Promise.all([inventoryService.listItems(), destinationsRequest]).then(([inventory, targets]) => {
      if (controller.signal.aborted) return;
      setItems(inventory);
      setDestinations(targets);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setLoadError(errorMessage(cause, "Không tải được danh mục kho."));
    });
    return () => controller.abort();
  }, [kind, lookupVersion]);

  function update(key: number, patch: Partial<ReturnType<typeof newLine>>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const values = new FormData(event.currentTarget);
    const note = String(values.get("note") ?? "").trim();
    setError("");
    setSaving(true);
    try {
      let result: StockPosting;
      if (kind === "Receipt") {
        result = await stockDocumentsService.receipt({
          requestId, note, supplierId: supplier?.id, externalReference: String(values.get("externalReference") ?? "").trim(),
          lines: lines.map(({ itemId, batchNumber, expirationDate, quantity, unitCost }) => ({
            itemId, batchNumber, expirationDate, quantity: Number(quantity), unitCost: Number(unitCost)
          }))
        });
      } else if (kind === "Count") {
        result = await stockDocumentsService.count({
          requestId, note, lines: lines.map(({ batchId, expected, quantity }) => ({
            batchId, expectedQuantity: expected, countedQuantity: Number(quantity)
          }))
        });
      } else if (kind === "Issue") {
        result = await stockDocumentsService.issue({
          requestId, note, purpose,
          lines: lines.map(({ itemId, batchId, quantity }) => ({
            itemId, quantity: Number(quantity), batchId: disposing ? batchId : undefined
          }))
        });
      } else {
        result = await stockDocumentsService.transfer({
          requestId, note, destinationClinicId: String(values.get("destinationClinicId") ?? ""),
          lines: lines.map(({ itemId, quantity }) => ({ itemId, quantity: Number(quantity) }))
        });
      }
      onPosted(result);
    } catch (cause) {
      setError(errorMessage(cause, "Không ghi được phiếu kho."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={stockPanel} onSubmit={(event) => void submit(event)}>
      <fieldset className="space-y-4" disabled={saving}>
        <legend className="text-lg font-semibold">{titles[kind]}</legend>
        {loadError && <p role="alert" className="text-sm text-red-700">{loadError} <button type="button" className="underline" onClick={() => {
          setLoadError(""); setLookupVersion((value) => value + 1);
        }}>Thử lại</button></p>}
        {!items && !loadError && <p role="status" className="text-sm">Đang tải danh mục kho…</p>}
        {kind === "Receipt" && (
          <div className="grid gap-3 lg:grid-cols-2">
            <SupplierPicker selected={supplier} onSelect={setSupplier} />
            <label className="space-y-1 text-sm font-medium">
              <span>Số chứng từ của nhà cung cấp</span>
              <input name="externalReference" className={field} maxLength={100} />
            </label>
          </div>
        )}
        {kind === "Transfer" && (
          <label className="block space-y-1 text-sm font-medium">
            <span>Chi nhánh nhận</span>
            <select className={field} name="destinationClinicId" aria-label="Chi nhánh nhận" required defaultValue="">
              <option value="">Chọn chi nhánh nhận</option>
              {destinations?.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}
            </select>
            <span className="block text-xs text-[var(--color-text-muted)]">Kho nhận cần có vật tư cùng mã và đơn vị tính.</span>
          </label>
        )}
        {kind === "Issue" && (
          <label className="block space-y-1 text-sm font-medium">
            <span>Mục đích xuất</span>
            <select className={field} aria-label="Mục đích xuất" value={purpose} onChange={(event) => {
              setPurpose(event.target.value as StockIssuePurpose);
              setLines((current) => current.map((line) => newLine(line.key)));
            }}>
              <option value="Procedure">Sử dụng cho thủ thuật theo FEFO</option>
              <option value="Disposal">Xuất hủy theo lô</option>
            </select>
          </label>
        )}
        {lines.map((line, index) => (
          <fieldset key={line.key} className="grid gap-3 rounded-[var(--radius)] border border-[var(--color-border)] p-3 sm:grid-cols-2">
            <legend className="px-1 text-sm font-semibold">Dòng {index + 1}</legend>
            <label className="space-y-1 text-sm font-medium">
              <span>Vật tư</span>
              <select required className={field} aria-label="Vật tư" value={line.itemId}
                onChange={(event) => update(line.key, { itemId: event.target.value, batchId: "", expected: 0, quantity: "" })}>
                <option value="">Chọn vật tư</option>
                {availableItems?.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name} · {item.unit}</option>)}
              </select>
            </label>
            {(kind === "Count" || disposing) && <BatchPicker key={line.itemId} itemId={line.itemId} selected={line.batchId} count={kind === "Count"}
              onSelect={(batch) => update(line.key, {
                batchId: batch?.id ?? "", expected: batch?.quantityOnHand ?? 0,
                quantity: batch && kind === "Count" ? String(batch.quantityOnHand) : ""
              })} />}
            <label className="space-y-1 text-sm font-medium">
              <span>{kind === "Count" ? "Số lượng thực đếm" : "Số lượng"}</span>
              <input type="number" min={kind === "Count" ? 0 : 1} max={2147483647} required className={field}
                value={line.quantity} onChange={(event) => update(line.key, { quantity: event.target.value })} />
            </label>
            {kind === "Receipt" && (
              <>
                <label className="space-y-1 text-sm font-medium">
                  <span>Mã lô</span>
                  <input required className={field} maxLength={100} value={line.batchNumber}
                    onChange={(event) => update(line.key, { batchNumber: event.target.value })} />
                </label>
                <label className="space-y-1 text-sm font-medium">
                  <span>Hạn dùng</span>
                  <input type="date" required className={field} value={line.expirationDate}
                    onChange={(event) => update(line.key, { expirationDate: event.target.value })} />
                </label>
                <label className="space-y-1 text-sm font-medium">
                  <span>Đơn giá nhập</span>
                  <input type="number" min={0} max={1000000000000} step="any" required className={field} value={line.unitCost}
                    onChange={(event) => update(line.key, { unitCost: event.target.value })} />
                </label>
              </>
            )}
            {lines.length > 1 && <button type="button" className={`${button} w-fit`}
              onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}>Bỏ dòng {index + 1}</button>}
          </fieldset>
        ))}
        <button type="button" className={button} disabled={lines.length >= 50} onClick={() => {
          const line = newLine(nextKey.current++);
          setLines((current) => [...current, line]);
        }}>Thêm dòng</button>
        <label className="block space-y-1 text-sm font-medium">
          <span>{kind === "Count" ? "Lý do kiểm kê" : kind === "Issue" ? "Lý do xuất kho" : "Ghi chú"}</span>
          <textarea className={field} name="note" rows={2} maxLength={1000} required={kind === "Count" || kind === "Issue"} />
        </label>
        {kind === "Transfer" && <p className="text-sm text-[var(--color-text-muted)]">Khi ghi phiếu, số lượng sẽ xuất khỏi kho nguồn theo hạn gần nhất. Kho nhận sẽ nhập khi xác nhận đã nhận hàng.</p>}
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={primary} disabled={!availableItems?.length || (kind === "Transfer" && !destinations?.length)}>
            {saving ? "Đang ghi…" : kind === "Transfer" ? "Xác nhận xuất đi" : "Ghi phiếu"}
          </button>
          <button type="button" className={button} onClick={onClose}>Quay lại</button>
        </div>
      </fieldset>
    </form>
  );
}

function BatchPicker({ itemId, selected, count, onSelect }: {
  itemId: string;
  selected: string;
  count: boolean;
  onSelect: (batch: InventoryBatch | undefined) => void;
}) {
  const [batches, setBatches] = useState<InventoryBatch[]>([]);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!itemId) return;
    let active = true;
    inventoryService.listBatches(itemId).then((list) => { if (active) setBatches(list); }).catch((cause) => {
      if (active) setError(errorMessage(cause, "Không tải được lô hàng."));
    });
    return () => { active = false; };
  }, [itemId, version]);

  return (
    <div className="space-y-1">
      <label className="block space-y-1 text-sm font-medium">
        <span>{count ? "Lô kiểm kê" : "Lô xuất hủy"}</span>
        <select required className={field} aria-label={count ? "Lô kiểm kê" : "Lô xuất hủy"} value={selected}
          onChange={(event) => onSelect(batches.find((batch) => batch.id === event.target.value))}>
          <option value="">Chọn lô</option>
          {batches.map((batch) => <option key={batch.id} value={batch.id}>
            {batch.batchNumber} · {batch.expirationDate} · Tồn {batch.quantityOnHand}{batch.isExpired ? " · Hết hạn" : ""}
          </option>)}
        </select>
      </label>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      {itemId && <button type="button" className="text-xs text-[var(--color-primary)] underline" onClick={() => {
        onSelect(undefined); setError(""); setBatches([]); setVersion((value) => value + 1);
      }}>Tải lại tồn lô</button>}
    </div>
  );
}

function SupplierPicker({ selected, onSelect }: { selected?: Supplier; onSelect: (supplier: Supplier | undefined) => void }) {
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<Supplier[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      stockDocumentsService.suppliers(search, 1, true, controller.signal).then((result) => {
        if (controller.signal.aborted) return;
        setOptions(result.items);
        setError("");
      }).catch((cause) => {
        if (!controller.signal.aborted) setError(errorMessage(cause, "Không tải được nhà cung cấp."));
      });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search]);

  return (
    <div className="space-y-2">
      <label className="block space-y-1 text-sm font-medium">
        <span>Tìm nhà cung cấp</span>
        <input className={field} type="search" maxLength={200} value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      <label className="block space-y-1 text-sm font-medium">
        <span>Nhà cung cấp</span>
        <select className={field} aria-label="Nhà cung cấp" value={selected?.id ?? ""}
          onChange={(event) => onSelect(options.find((supplier) => supplier.id === event.target.value))}>
          <option value="">Không có nhà cung cấp</option>
          {selected && !options.some((item) => item.id === selected.id) && <option value={selected.id}>{selected.name}</option>}
          {options.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
        </select>
      </label>
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
