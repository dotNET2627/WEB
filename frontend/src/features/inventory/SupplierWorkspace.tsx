"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Filter, Loader2, Pencil, Plus, Search, Truck, X } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { StatusTag } from "@/components/ui/status-tag";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { stockDocumentsService as stock, type Supplier } from "@/services/stock-documents-service";
import type { PagedResponse } from "@/types/api";
import { errorMessage, field } from "./stock-controls";

const label = "flex min-w-0 flex-col gap-1.5 text-sm font-medium text-slate-800";
const controls = field + " h-10 min-w-0 flex-1 sm:min-w-44";

export function SupplierWorkspace() {
  const { user, hasPermission } = useAuth();
  if (!user?.activeClinicId) return <p role="status">Vui lòng chọn chi nhánh.</p>;
  if (!hasPermission("inventory.read")) return <p role="alert">Bạn không có quyền xem nhà cung cấp.</p>;
  return <SupplierList key={user.activeClinicId} />;
}

function SupplierList() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canManage = hasPermission("inventory.import");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("yes");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<PagedResponse<Supplier>>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState<Supplier | "new" | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const data = await stock.suppliers(search.trim(), page, status === "yes", controller.signal);
        if (!controller.signal.aborted) setResult(data);
      } catch (err) {
        if (!controller.signal.aborted) setError(errorMessage(err, "Không tải được danh sách nhà cung cấp."));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, search ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, page, status, revision]);

  function reload() {
    setLoading(true);
    setError("");
    setRevision(value => value + 1);
  }

  const columns: Column<Supplier>[] = [
    {
      key: "name",
      header: "Nhà cung cấp",
      render: (supplier) => (
        <div className="min-w-0 space-y-1 py-1">
          <p className="font-semibold text-slate-900">{supplier.name}</p>
          {supplier.note && <p className="line-clamp-2 whitespace-pre-wrap text-xs text-slate-500">{supplier.note}</p>}
        </div>
      )
    },
    {
      key: "contact",
      header: "Liên hệ",
      render: (supplier) => (
        <div className="min-w-0 space-y-1 text-sm">
          <p className="whitespace-nowrap tabular-nums text-slate-800">{supplier.phone || "—"}</p>
          <p className="break-all text-slate-500">{supplier.email || "—"}</p>
        </div>
      )
    },
    {
      key: "address",
      header: "Địa chỉ",
      render: (supplier) => <p className="max-w-72 break-words text-sm text-slate-700">{supplier.address || "—"}</p>
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (supplier) => (
        <StatusTag variant={supplier.isActive ? "success" : "neutral"}>
          {supplier.isActive ? "Đang dùng" : "Ngừng dùng"}
        </StatusTag>
      )
    },
    {
      key: "actions",
      header: "Thao tác",
      align: "right",
      width: "5rem",
      render: (supplier) => canManage ? (
        <button type="button" className="inline-grid size-9 cursor-pointer place-items-center rounded-lg text-teal-800 hover:bg-teal-50"
          aria-label={`Sửa ${supplier.name}`} title="Sửa nhà cung cấp" onClick={() => setEditor(supplier)}>
          <Pencil className="size-4" aria-hidden="true" />
        </button>
      ) : <span className="text-xs text-slate-400">—</span>
    }
  ];

  const filtered = !!(search.trim() || status !== "yes");

  return (
    <section className="w-full min-w-0 max-w-full space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Nhà cung cấp</h1>
          <p className="mt-0.5 text-sm text-slate-500">Danh sách nhà cung cấp của chi nhánh, dùng khi nhập kho và nhập Excel phiếu nhập.</p>
        </div>
        {canManage && (
          <button type="button" className="ui-button-primary whitespace-nowrap" onClick={() => setEditor("new")}>
            <Plus className="size-4" aria-hidden="true" /> Thêm nhà cung cấp
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <h2 className="flex items-center gap-2 bg-gradient-to-r from-cyan-950 to-teal-700 px-4 py-2.5 text-sm font-semibold text-white">
          <Filter className="size-4" aria-hidden="true" /> Bộ lọc
        </h2>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="flex h-10 min-w-48 flex-1 items-center rounded-lg border border-slate-300 sm:max-w-md">
            <Search className="ml-3 size-4 shrink-0 text-slate-400" aria-hidden="true" />
            <input type="search" aria-label="Tìm kiếm nhà cung cấp" className="h-full min-w-0 flex-1 px-2.5 text-sm focus-visible:-outline-offset-2"
              placeholder="Tìm theo tên nhà cung cấp..." value={search}
              onChange={event => { setSearch(event.target.value); setPage(1); }} />
          </div>
          <select aria-label="Trạng thái" className={controls} value={status}
            onChange={event => { setStatus(event.target.value); setPage(1); }}>
            <option value="yes">Đang dùng</option>
            <option value="all">Tất cả trạng thái</option>
          </select>
          {filtered && (
            <button type="button" className="cursor-pointer text-slate-600" title="Xóa bộ lọc" aria-label="Xóa bộ lọc"
              onClick={() => { setSearch(""); setStatus("yes"); setPage(1); }}>
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <DataTable<Supplier>
        columns={columns}
        data={result?.items ?? []}
        keyExtractor={supplier => supplier.id}
        minWidth="760px"
        isLoading={loading}
        error={error}
        onRetry={reload}
        page={result?.page ?? page}
        pageSize={result?.pageSize ?? 20}
        totalCount={result?.totalCount ?? 0}
        onPageChange={setPage}
        isFiltered={filtered}
        onClearFilter={() => { setSearch(""); setStatus("yes"); setPage(1); }}
        emptyTitle="Chưa có nhà cung cấp"
        emptyDescription={filtered ? "Thử xóa bộ lọc hoặc đổi từ khóa tìm kiếm." : "Bấm Thêm nhà cung cấp để tạo nhà cung cấp đầu tiên."}
      />

      {editor && (
        <SupplierDialog
          supplier={editor === "new" ? undefined : editor}
          onClose={() => setEditor(null)}
          onSaved={(supplier) => {
            showToast(editor === "new" ? `Đã thêm nhà cung cấp ${supplier.name}.` : `Đã cập nhật nhà cung cấp ${supplier.name}.`, "success");
            setEditor(null);
            setPage(1);
            reload();
          }}
        />
      )}
    </section>
  );
}

function SupplierDialog({ supplier, onClose, onSaved }: {
  supplier?: Supplier;
  onClose: () => void;
  onSaved: (supplier: Supplier) => void;
}) {
  const [name, setName] = useState(supplier?.name ?? "");
  const [phone, setPhone] = useState(supplier?.phone ?? "");
  const [email, setEmail] = useState(supplier?.email ?? "");
  const [address, setAddress] = useState(supplier?.address ?? "");
  const [note, setNote] = useState(supplier?.note ?? "");
  const [isActive, setIsActive] = useState(supplier?.isActive ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName) return setError("Tên nhà cung cấp không được để trống.");
    if (trimmedName.length > 200) return setError("Tên nhà cung cấp tối đa 200 ký tự.");
    if (phone.trim().length > 40) return setError("Số điện thoại tối đa 40 ký tự.");
    if (trimmedEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail) || trimmedEmail.length > 254))
      return setError("Email không hợp lệ.");
    if (address.trim().length > 300) return setError("Địa chỉ tối đa 300 ký tự.");
    if (note.trim().length > 1000) return setError("Ghi chú tối đa 1.000 ký tự.");
    setError("");
    setBusy(true);
    try {
      const saved = await stock.saveSupplier(supplier?.id, {
        name: trimmedName,
        phone: phone.trim() || null,
        email: trimmedEmail || null,
        address: address.trim() || null,
        note: note.trim() || null,
        isActive
      });
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err, "Không lưu được nhà cung cấp."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer isOpen title={supplier ? "Chỉnh sửa nhà cung cấp" : "Thêm nhà cung cấp"}
      description={supplier ? supplier.name : "Thông tin nhà cung cấp dùng cho phiếu nhập kho"}
      onClose={() => { if (!busy) onClose(); }}
      footer={<div className="flex w-full flex-col items-center gap-2">
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex gap-3">
          <button form="supplier-editor" type="submit" className="ui-button-primary min-w-28" disabled={busy}>
            {busy ? "Đang lưu..." : "Lưu"}
          </button>
          <button type="button" className="ui-button min-w-24" disabled={busy} onClick={onClose}>Đóng</button>
        </div>
      </div>}>
      <form id="supplier-editor" className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-700 sm:col-span-2">
          <Truck className="size-4 text-teal-700" aria-hidden="true" />
          Nhà cung cấp đang hoạt động sẽ hiện trong ô chọn Nhà cung cấp khi tạo phiếu nhập kho.
        </div>
        <label className={label + " sm:col-span-2"}>Tên nhà cung cấp *
          <input className={field} name="name" required maxLength={200} autoFocus value={name}
            onChange={event => setName(event.target.value)} placeholder="VD: Công ty Vật tư Y tế Việt Nam" />
        </label>
        <label className={label}>Số điện thoại
          <input className={field} name="phone" type="tel" maxLength={40} value={phone}
            onChange={event => setPhone(event.target.value)} placeholder="VD: 0901 234 567" />
        </label>
        <label className={label}>Email
          <input className={field} name="email" type="email" maxLength={254} value={email}
            onChange={event => setEmail(event.target.value)} placeholder="VD: lienhe@nhacungcap.vn" />
        </label>
        <label className={label + " sm:col-span-2"}>Địa chỉ
          <input className={field} name="address" maxLength={300} value={address}
            onChange={event => setAddress(event.target.value)} placeholder="Địa chỉ nhà cung cấp" />
        </label>
        <label className={label + " sm:col-span-2"}>Ghi chú
          <textarea className={field + " min-h-20"} name="note" rows={3} maxLength={1000} value={note}
            onChange={event => setNote(event.target.value)} placeholder="Ghi chú thêm" />
        </label>
        <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 sm:col-span-2">
          <input type="checkbox" className="size-4 accent-teal-700" checked={isActive}
            onChange={event => setIsActive(event.target.checked)} />
          Đang hoạt động (cho phép chọn trên phiếu nhập)
        </label>
      </form>
    </Drawer>
  );
}
