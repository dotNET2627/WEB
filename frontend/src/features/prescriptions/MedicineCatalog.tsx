"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Filter, Plus, Search } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { medicineService, type Medicine } from "@/services/prescription-service";
import { MedicineForm } from "./MedicineForm";
import { fieldClass, primaryClass } from "./styles";

const searchFields = { name: "Tên", unit: "Đơn vị", route: "Cách dùng" };
type SearchField = keyof typeof searchFields;
const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
const collator = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });
const date = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });

export function MedicineCatalog() {
  const { user, isLoading, hasPermission } = useAuth();
  if (isLoading) return <p role="status">Đang tải…</p>;
  if (!user?.activeClinicId) return <p>Chọn chi nhánh để xem danh mục thuốc.</p>;
  if (!hasPermission("prescriptions.read")) return <p role="alert">Bạn chưa có quyền xem thuốc.</p>;
  return <Catalog key={user.activeClinicId} />;
}

function Catalog() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<Medicine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [field, setField] = useState<SearchField>("name");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState({ key: "createdAt", ascending: false });
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [form, setForm] = useState<Medicine | "new" | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    medicineService.list(controller.signal).then(data => {
      if (!controller.signal.aborted) setItems(data);
    }).catch(err => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Không tải được danh mục thuốc.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [revision]);

  const categories = [...new Set(items.map(item => item.category))].sort(collator.compare);
  const term = normalize(search.trim());
  const filtered = items.filter(item => (!category || item.category === category) && normalize(item[field]).includes(term));
  filtered.sort((a, b) => {
    const key = sort.key as keyof Medicine;
    const diff = key === "createdAt" ? Date.parse(a.createdAt) - Date.parse(b.createdAt) : collator.compare(a[key], b[key]);
    return sort.ascending ? diff : -diff;
  });

  function clear() {
    setCategory("");
    setSearch("");
    setPage(1);
  }

  const columns: Column<Medicine>[] = [
    { key: "name", header: "Tên", sortable: true, width: "32%", render: row =>
      <button type="button" className="cursor-pointer text-left font-semibold text-teal-800 hover:underline"
        onClick={() => setForm(row)}>{row.name}</button> },
    { key: "category", header: "Danh mục", width: "28%" },
    { key: "unit", header: "Đơn vị", sortable: true },
    { key: "route", header: "Cách dùng", sortable: true },
    { key: "createdAt", header: "Ngày tạo", sortable: true, align: "center",
      render: row => <time dateTime={row.createdAt}>{date.format(new Date(row.createdAt))}</time> },
  ];

  return (
    <section className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Quản lý thuốc</h1>
        {hasPermission("patients.read") && (
          <Link className="text-sm font-medium text-teal-800 hover:underline" href="/dental/prescriptions?view=orders">Đơn đã kê</Link>
        )}
      </header>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <h2 className="flex items-center gap-2 bg-gradient-to-r from-cyan-950 to-teal-700 px-4 py-2.5 text-sm font-semibold text-white">
          <Filter className="size-4" /> Bộ lọc
        </h2>
        <div className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <div className="flex min-w-0 flex-auto items-center rounded-lg border border-slate-300 sm:max-w-md">
            <select className="rounded-l-lg border-r border-slate-200 bg-slate-50 px-3 py-2.5" aria-label="Tìm theo"
              value={field} onChange={e => { setField(e.target.value as SearchField); setPage(1); }}>
              {Object.entries(searchFields).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
            </select>
            <Search className="ml-3 size-4 shrink-0 text-slate-400" />
            <input type="search" aria-label="Tìm thuốc" className="min-w-0 flex-1 rounded-r-lg px-2 py-2.5 outline-teal-700"
              value={search} placeholder={field === "name" ? "Tìm tên thuốc" : "Tìm theo " + searchFields[field].toLowerCase()}
              onChange={e => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <select aria-label="Lọc danh mục" className={fieldClass + " min-w-0 sm:max-w-xs"} value={category}
            onChange={e => { setCategory(e.target.value); setPage(1); }}>
            <option value="">Tất cả danh mục</option>
            {categories.map(value => <option key={value}>{value}</option>)}
          </select>
          {(search || category) && <button type="button" className="text-teal-800 hover:underline" onClick={clear}>Xóa bộ lọc</button>}
          {hasPermission("inventory.import") &&
            <button type="button" disabled={loading || !!error} className={primaryClass + " ml-auto inline-flex items-center gap-2"}
              onClick={() => setForm("new")}><Plus className="size-4" /> Tạo mới</button>}
        </div>
      </div>
      <DataTable columns={columns} keyExtractor={row => row.id} minWidth="720px"
        data={filtered.slice((page - 1) * size, page * size)} isLoading={loading} error={error}
        onRetry={() => { setError(""); setLoading(true); setRevision(r => r + 1); }}
        sortColumn={sort.key} sortDirection={sort.ascending ? "asc" : "desc"}
        onSort={key => { setSort({ key, ascending: sort.key === key ? !sort.ascending : key !== "createdAt" }); setPage(1); }}
        page={page} pageSize={size} totalCount={filtered.length} onPageChange={setPage}
        onPageSizeChange={n => { setSize(n); setPage(1); }} isFiltered={!!(search || category)} onClearFilter={clear}
        emptyTitle="Chưa có loại thuốc nào" emptyDescription="Danh mục thuốc của chi nhánh đang trống." />
      {form && <MedicineForm medicine={form === "new" ? undefined : form}
        readOnly={form !== "new" && !hasPermission("inventory.adjust")}
        items={items} onClose={() => setForm(null)} onSaved={saved => {
          setItems(previous => [saved, ...previous.filter(item => item.id !== saved.id)]);
          clear();
          setSort({ key: "createdAt", ascending: false });
          setForm(null);
          showToast(form === "new" ? "Đã thêm loại thuốc." : "Đã cập nhật thuốc.", "success");
        }} />}
    </section>
  );
}
