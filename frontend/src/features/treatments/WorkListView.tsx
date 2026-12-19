"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Filter, ImageIcon, Plus, RefreshCw, Search } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { MedicalImageUploadDialog } from "@/features/patients/images/MedicalImageUploadDialog";
import { MedicalImagePreview } from "@/features/patients/images/MedicalImageGallery";
import { DicomViewer } from "@/features/patients/images/DicomViewer";
import { useAuth } from "@/hooks/useAuth";
import { patientService } from "@/services/patient-service";
import type { PagedResponse } from "@/types/api";
import type { TreatmentWorkRow } from "@/types/patient";

const scopes = [
  ["patient", "Bệnh nhân", "Tên hoặc mã bệnh nhân"],
  ["doctor", "Y bác sĩ", "Tên bác sĩ"],
  ["current", "Điều trị lần này", "Nội dung lần này"],
  ["next", "Điều trị lần tới", "Nội dung lần tới"],
];
const initial = { scope: "patient", search: "", from: "", to: "", ascending: false, page: 1, pageSize: 20 };
const dateField = "min-w-0 flex-1 rounded-md bg-white px-2 py-2 text-sm outline-teal-700";
const textCell = "whitespace-pre-wrap [overflow-wrap:anywhere] py-3 leading-6";

export function WorkListView() {
  const { user, hasPermission } = useAuth();
  if (!user?.activeClinicId) return <p role="status">Vui lòng chọn chi nhánh.</p>;
  if (!hasPermission("patients.read")) return <p role="alert">Bạn không có quyền xem hồ sơ bệnh nhân.</p>;
  return <WorkList key={user.activeClinicId} canAdd={hasPermission("patients.update")} />;
}

function WorkList({ canAdd }: { canAdd: boolean }) {
  const [filter, setFilter] = useState(initial);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<PagedResponse<TreatmentWorkRow>>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<{ mode: "upload" | "view"; row: TreatmentWorkRow }>();
  const [imageIndex, setImageIndex] = useState(0);
  const invalid = !!(filter.from && filter.to && filter.from > filter.to);
  const filtered = !!(filter.search || filter.from || filter.to);

  function change(values: Partial<typeof initial>) {
    setFilter(previous => ({ ...previous, page: 1, ...values }));
    setError("");
    setLoading(true);
  }
  function reload() {
    setLoading(true);
    setError("");
    setRevision(v => v + 1);
  }

  useEffect(() => {
    if (invalid) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      const params = new URLSearchParams({
        page: String(filter.page), pageSize: String(filter.pageSize),
        scope: filter.scope, ascending: String(filter.ascending),
      });
      if (filter.search.trim()) params.set("search", filter.search.trim());
      if (filter.from) params.set("from", filter.from);
      if (filter.to) params.set("to", filter.to);
      try {
        const data = await patientService.getWork(params, signal);
        if (!signal.aborted) {
          const last = Math.max(1, Math.ceil(data.totalCount / filter.pageSize));
          if (filter.page > last) setFilter(prev => ({ ...prev, page: last }));
          else setResult(data);
        }
      } catch (err) {
        if (!signal.aborted) setError(err instanceof Error ? err.message : "Không tải được danh sách công việc.");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }, filter.search ? 250 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [filter, invalid, revision]);

  const columns: Column<TreatmentWorkRow>[] = [
    { key: "patientName", header: "Bệnh nhân", width: "19%", render: row => (
      <Link href={`/dental/patients/${row.patientId}?tab=treatment-progress`} title="Mở quá trình điều trị"
        className="block py-3 font-semibold text-teal-800 hover:underline">
        {row.patientName}
        {row.patientCode && <span className="mt-1 block text-xs font-normal text-slate-500">{row.patientCode}</span>}
      </Link>
    ) },
    { key: "doctorName", header: "Y bác sĩ", width: "16%", render: row => row.doctorName || "—" },
    { key: "currentTreatment", header: "Điều trị lần này", width: "24%", render: row =>
      <p className={textCell}>{row.currentTreatment || "—"}</p> },
    { key: "nextTreatment", header: "Điều trị lần tới", render: row =>
      <p className={textCell + (row.nextTreatment ? " font-medium text-teal-900" : " text-slate-400")}>{row.nextTreatment || "—"}</p> },
    { key: "date", header: "Thời gian", width: "142px", align: "center", sortable: true, render: row =>
      <time dateTime={row.date} className="whitespace-nowrap tabular-nums">{row.date.split("-").reverse().join("/")}</time> },
  ];
  columns.push({
    key: "images", header: "Hình ảnh", width: "86px", align: "center", render: row => {
      const hasImages = Boolean(row.images?.length);
      if (!hasImages && !canAdd) return "—";
      const label = hasImages ? "Xem hình ảnh" : "Thêm hình ảnh";
      return <button type="button" title={label} aria-label={`${label} · ${row.patientName} · ${row.date}`}
        onClick={() => { setImageIndex(0); setDialog({ mode: hasImages ? "view" : "upload", row }); }}
        className="inline-grid size-9 cursor-pointer place-items-center rounded-lg bg-teal-800 text-white hover:bg-teal-900">
        {hasImages ? <ImageIcon className="size-5" /> : <Plus className="size-5" />}
      </button>;
    },
  });
  const image = dialog?.mode === "view" ? dialog.row.images[imageIndex] : undefined;

  return (
    <section aria-label="Công việc" className="min-w-0 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-slate-900">Công việc</h1>
        <button type="button" className="ui-button" onClick={reload} disabled={loading || invalid}>
          <RefreshCw className="size-4" /> Làm mới
        </button>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <h2 className="flex items-center gap-2 bg-gradient-to-r from-cyan-950 to-teal-700 px-4 py-2.5 text-sm font-semibold text-white">
          <Filter className="size-4" /> Bộ lọc
        </h2>
        <div className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <div className="flex min-w-0 flex-auto items-center rounded-lg border border-slate-300 sm:max-w-md">
            <select className="max-w-[44%] rounded-l-lg border-r border-slate-200 bg-slate-50 px-3 py-2.5"
              aria-label="Tìm theo" value={filter.scope} onChange={e => change({ scope: e.target.value })}>
              {scopes.map(([id, title]) => <option value={id} key={id}>{title}</option>)}
            </select>
            <Search className="ml-3 size-4 shrink-0 text-slate-400" />
            <input type="search" aria-label="Tìm công việc" maxLength={200} className="min-w-0 flex-1 rounded-r-lg px-2 py-2.5 outline-teal-700"
              placeholder={scopes.find(s => s[0] === filter.scope)?.[2]} value={filter.search}
              onChange={e => change({ search: e.target.value })} />
          </div>
          <div className="flex min-w-0 flex-auto items-center gap-1 rounded-lg border border-slate-300 p-0.5 sm:max-w-sm">
            <input aria-label="Từ ngày" title="Từ ngày" type="date" className={dateField} value={filter.from}
              max={filter.to || undefined} onChange={e => change({ from: e.target.value })} />
            <ArrowRight className="size-4 shrink-0 text-slate-400" />
            <input aria-label="Đến ngày" title="Đến ngày" type="date" className={dateField} value={filter.to}
              min={filter.from || undefined} onChange={e => change({ to: e.target.value })} />
          </div>
          {filtered && <button type="button" onClick={() => change(initial)} className="cursor-pointer font-medium text-teal-800 hover:underline">Xóa bộ lọc</button>}
        </div>
      </div>
      {invalid ? <p role="alert" className="text-sm text-red-700">Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</p> : (
        <DataTable columns={columns} data={result?.items ?? []} keyExtractor={row => row.id}
          minWidth="920px" isLoading={loading} error={error} onRetry={reload}
          sortColumn="date" sortDirection={filter.ascending ? "asc" : "desc"}
          onSort={() => change({ ascending: !filter.ascending })}
          page={filter.page} pageSize={filter.pageSize} totalCount={result?.totalCount ?? 0}
          onPageChange={page => change({ page })} onPageSizeChange={pageSize => change({ pageSize })}
          isFiltered={filtered} onClearFilter={() => change(initial)}
          emptyTitle="Chưa có lần điều trị nào"
          emptyDescription="Các lần điều trị được ghi trong hồ sơ bệnh nhân tại chi nhánh này sẽ xuất hiện ở đây." />
      )}
      {dialog?.mode === "upload" && <MedicalImageUploadDialog patientId={dialog.row.patientId}
        treatmentProgressId={dialog.row.id} initialDate={dialog.row.date} description={dialog.row.patientName}
        onClose={() => setDialog(undefined)} onUploaded={reload} />}
      {dialog?.mode === "view" && image && <Drawer isOpen width="wide" title="Hình ảnh điều trị"
        description={`${dialog.row.patientName} · ${dialog.row.date.split("-").reverse().join("/")}`}
        onClose={() => setDialog(undefined)}
        footer={canAdd && <button type="button" className="ui-button-primary"
          onClick={() => setDialog({ mode: "upload", row: dialog.row })}><Plus size={16} /> Thêm hình ảnh</button>}>
        {dialog.row.images.length > 1 && <label className="mb-3 block text-sm">Chọn ảnh
          <select className="ui-field" value={imageIndex} onChange={event => setImageIndex(Number(event.target.value))}>
            {dialog.row.images.map((item, index) => <option key={item.id} value={index}>{item.title}</option>)}
          </select></label>}
        <figure>
          <div className="relative flex h-[min(56vh,32rem)] flex-col overflow-hidden rounded-lg bg-slate-900">
            {image.contentType.startsWith("image/")
              ? <MedicalImagePreview image={image} className="object-contain" />
              : <DicomViewer key={image.id} image={image} transform={{}} />}
          </div>
          <figcaption className="mt-2 text-sm">{image.title}</figcaption>
        </figure>
      </Drawer>}
    </section>
  );
}
