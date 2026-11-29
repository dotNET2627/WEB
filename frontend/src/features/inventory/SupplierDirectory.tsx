"use client";

import { useEffect, useState, type FormEvent } from "react";
import { StatusTag } from "@/components/ui/status-tag";
import { stockDocumentsService, type Supplier } from "@/services/stock-documents-service";
import type { PagedResponse } from "@/types/api";
import { button, errorMessage, field, primary, StockPagination, stockPanel } from "./stock-controls";

export function SupplierDirectory({ canManage }: { canManage: boolean }) {
  const [query, setQuery] = useState({ search: "", page: 1 });
  const [result, setResult] = useState<PagedResponse<Supplier>>();
  const [error, setError] = useState("");
  const [editor, setEditor] = useState<Supplier | "new">();
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    stockDocumentsService.suppliers(query.search, query.page, false, controller.signal).then((page) => {
      if (!controller.signal.aborted) setResult(page);
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(errorMessage(cause, "Không tải được nhà cung cấp."));
    });
    return () => controller.abort();
  }, [query]);

  function load(search: string, page: number) {
    setResult(undefined);
    setError("");
    setQuery({ search, page });
  }

  if (editor) {
    return <SupplierEditor supplier={editor === "new" ? undefined : editor} onClose={() => setEditor(undefined)}
      onSaved={(supplier) => {
        setNotice(`Đã lưu nhà cung cấp ${supplier.name}.`);
        setEditor(undefined);
        load(query.search, 1);
      }} />;
  }

  return (
    <section className={`${stockPanel} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Nhà cung cấp của chi nhánh</h2>
        {canManage && <button type="button" className={primary} onClick={() => setEditor("new")}>Thêm nhà cung cấp</button>}
      </div>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault(); load(String(new FormData(event.currentTarget).get("search") ?? "").trim(), 1);
      }}>
        <label className="block min-w-44 space-y-1 text-sm font-medium">
          <span>Tên nhà cung cấp</span>
          <input type="search" className={field} name="search" maxLength={200} defaultValue={query.search} />
        </label>
        <button className={button} type="submit">Tìm</button>
      </form>
      {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error} <button type="button" className="underline" onClick={() => load(query.search, query.page)}>Thử lại</button></p>}
      {!result && !error && <p role="status">Đang tải danh mục…</p>}
      {result?.items.length === 0 && <p className="text-sm">Không tìm thấy nhà cung cấp.</p>}
      {result && (
        <>
          <ul className="divide-y divide-[var(--color-border)]">
            {result.items.map((supplier) => (
              <li key={supplier.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0 space-y-1 text-sm">
                  <p className="font-semibold">{supplier.name} <StatusTag variant={supplier.isActive ? "success" : "neutral"}>
                    {supplier.isActive ? "Đang dùng" : "Ngừng dùng"}
                  </StatusTag></p>
                  {(supplier.phone || supplier.email) && <p className="break-words text-[var(--color-text-muted)]">{[supplier.phone, supplier.email].filter(Boolean).join(" · ")}</p>}
                  {supplier.address && <p className="break-words">{supplier.address}</p>}
                  {supplier.note && <p className="whitespace-pre-wrap break-words">{supplier.note}</p>}
                </div>
                {canManage && <button type="button" className={button} onClick={() => setEditor(supplier)}>Chỉnh sửa</button>}
              </li>
            ))}
          </ul>
          <StockPagination result={result} onPage={(page) => load(query.search, page)} />
        </>
      )}
    </section>
  );
}

function SupplierEditor({ supplier, onClose, onSaved }: {
  supplier?: Supplier;
  onClose: () => void;
  onSaved: (supplier: Supplier) => void;
}) {
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const text = (key: string) => String(values.get(key) ?? "").trim();
    setError("");
    setSaving(true);
    try {
      onSaved(await stockDocumentsService.saveSupplier(supplier?.id, {
        name: text("name"), phone: text("phone"), email: text("email"),
        address: text("address"), note: text("note"), isActive: values.has("active")
      }));
    } catch (cause) {
      setError(errorMessage(cause, "Không lưu được nhà cung cấp."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={stockPanel} onSubmit={(event) => void submit(event)}>
      <fieldset className="space-y-4" disabled={saving}>
        <legend className="text-lg font-semibold">{supplier ? "Sửa nhà cung cấp" : "Thêm nhà cung cấp"}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-medium"><span>Tên nhà cung cấp</span><input className={field} name="name" required maxLength={200} defaultValue={supplier?.name} /></label>
          <label className="space-y-1 text-sm font-medium"><span>Điện thoại</span><input className={field} type="tel" name="phone" maxLength={40} defaultValue={supplier?.phone ?? ""} /></label>
          <label className="space-y-1 text-sm font-medium"><span>Email</span><input className={field} type="email" name="email" maxLength={254} defaultValue={supplier?.email ?? ""} /></label>
          <label className="space-y-1 text-sm font-medium"><span>Địa chỉ</span><input className={field} name="address" maxLength={300} defaultValue={supplier?.address ?? ""} /></label>
          <label className="space-y-1 text-sm font-medium sm:col-span-2"><span>Ghi chú</span><textarea className={field} name="note" maxLength={1000} defaultValue={supplier?.note ?? ""} /></label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={supplier?.isActive ?? true} /> Cho phép chọn trên phiếu nhập</label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={primary}>{saving ? "Đang lưu…" : "Lưu nhà cung cấp"}</button>
          <button type="button" className={button} onClick={onClose}>Quay lại</button>
        </div>
      </fieldset>
    </form>
  );
}
