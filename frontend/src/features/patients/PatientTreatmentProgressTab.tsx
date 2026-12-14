"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { clinicDate } from "@/lib/format";
import { doctorService } from "@/services/doctor-service";
import { patientService } from "@/services/patient-service";
import {
  IMAGE_TYPES, type MedicalImageType, type PatientDetail, type TreatmentProgressEntry as Entry,
  type TreatmentProgressInput,
} from "@/types/patient";

const field = "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:outline-teal-700";
const label = "flex min-w-0 flex-col gap-1.5 text-sm font-medium";
const displayDate = (date: string) => date.split("-").reverse().join("/");
const albumName = (value: Entry["album"]) => IMAGE_TYPES.find(t => t.type === value)?.label;
const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
type Panel = { mode: "form"; entry?: Entry } | { mode: "delete"; entry: Entry };

export function ProgressForm({ patient, entry, onClose, onSaved }: {
  patient: PatientDetail; entry?: Entry; onClose: () => void; onSaved: (entry: Entry) => void;
}) {
  const { user, hasPermission } = useAuth();
  const clinicId = user?.activeClinicId;
  const canList = hasPermission("doctors.read");
  const [doctors, setDoctors] = useState(() => {
    const names = new Map<string, string>();
    if (patient.primaryDoctorId && patient.primaryDoctorName) names.set(patient.primaryDoctorId, patient.primaryDoctorName);
    if (entry?.doctorId && entry.doctorName) names.set(entry.doctorId, entry.doctorName);
    return names;
  });
  const [doctorError, setDoctorError] = useState(false);
  const [form, setForm] = useState<TreatmentProgressInput>(() => ({
    date: entry?.date ?? clinicDate(),
    doctorId: entry ? entry.doctorId : patient.primaryDoctorName ? patient.primaryDoctorId ?? null : null,
    album: entry?.album ?? null,
    currentTreatment: entry?.currentTreatment ?? "",
    nextTreatment: entry?.nextTreatment ?? "",
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!clinicId || !canList) return;
    let current = true;
    async function load(id: string) {
      const names = new Map<string, string>();
      for (let page = 1; current; page++) {
        const result = await doctorService.getDoctors({ clinicId: id, page, pageSize: 100 });
        for (const d of result.items) names.set(d.id, d.doctorName || d.email || d.medicalLicenseNumber);
        if (!result.items.length || page * 100 >= result.totalCount) break;
      }
      if (current) setDoctors(previous => new Map([...previous, ...names]));
    }
    load(clinicId).catch(() => { if (current) setDoctorError(true); });
    return () => { current = false; };
  }, [clinicId, canList]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      onSaved(await patientService.saveTreatmentProgress(patient.id, form, entry));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được lần điều trị.");
      setBusy(false);
    }
  }

  return (
    <Drawer isOpen width="full" title={entry ? "Sửa quá trình điều trị" : "Thêm quá trình điều trị"}
      description={patient.fullName} onClose={() => { if (!busy) onClose(); }}
      footer={<div className="flex w-full flex-wrap items-center justify-center gap-3">
        {error && <p className="w-full text-center text-sm text-red-700" role="alert">{error}</p>}
        <button form="progress-form" type="submit" className="ui-button-primary min-w-32" disabled={busy}>{busy ? "Đang lưu…" : "Lưu"}</button>
        <button type="button" className="ui-button min-w-32" disabled={busy} onClick={onClose}>Đóng</button>
      </div>}>
      <form id="progress-form" onSubmit={save}>
        <fieldset className="grid min-w-0 gap-5 md:grid-cols-2" disabled={busy}>
          <div className="space-y-4">
            <label className={label}>Y bác sĩ
              <select className={field} aria-label="Y bác sĩ" value={form.doctorId ?? ""}
                onChange={e => setForm({ ...form, doctorId: e.target.value || null })}>
                <option value="">Chọn y bác sĩ</option>
                {[...doctors].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            {doctorError && <p role="alert" className="text-xs text-amber-800">Không tải được danh sách bác sĩ.</p>}
            <label className={label}>Album
              <select className={field} aria-label="Album" value={form.album ?? ""}
                onChange={e => setForm({ ...form, album: (e.target.value || null) as MedicalImageType | null })}>
                <option value="">Chọn album</option>
                {IMAGE_TYPES.map(t => <option key={t.type} value={t.type}>{t.label}</option>)}
              </select>
            </label>
            <label className={label}><span>Thời gian <span className="text-red-600" aria-hidden="true">*</span></span>
              <input type="date" aria-label="Thời gian" className={field} required value={form.date}
                onChange={e => setForm({ ...form, date: e.target.value })} />
            </label>
          </div>
          <div className="space-y-4">
            <label className={label}>Điều trị lần này
              <textarea className={field} rows={4} maxLength={5000} value={form.currentTreatment} placeholder="Điều trị lần này"
                onChange={e => setForm({ ...form, currentTreatment: e.target.value })} />
            </label>
            <label className={label}>Điều trị lần tới
              <textarea className={field} rows={4} maxLength={5000} value={form.nextTreatment} placeholder="Điều trị lần tới"
                onChange={e => setForm({ ...form, nextTreatment: e.target.value })} />
            </label>
          </div>
        </fieldset>
      </form>
    </Drawer>
  );
}

export function PatientTreatmentProgressTab({ patient }: { patient: PatientDetail }) {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission("patients.update");
  const { showToast } = useToast();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [ascending, setAscending] = useState(false);
  const [scope, setScope] = useState("all");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  useEffect(() => {
    let current = true;
    patientService.getTreatmentProgress(patient.id)
      .then(rows => { if (current) setEntries(rows); })
      .catch(err => { if (current) setError(err instanceof Error ? err.message : "Không tải được quá trình điều trị."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [patient.id, revision]);

  function clearFilters() {
    setFrom("");
    setTo("");
    setSearch("");
    setScope("all");
  }

  async function remove() {
    if (panel?.mode !== "delete" || deleting) return;
    setDeleting(true);
    try {
      await patientService.deleteTreatmentProgress(patient.id, panel.entry);
      setEntries(rows => rows.filter(row => row.id !== panel.entry.id));
      setPanel(null);
      showToast("Đã xóa lần điều trị.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Không xóa được lần điều trị.", "error");
    } finally {
      setDeleting(false);
    }
  }

  const query = normalize(search.trim());
  const filtered = entries.filter(row => {
    if ((from && row.date < from) || (to && row.date > to)) return false;
    const text = scope === "doctor" ? row.doctorName ?? "" : scope === "current" ? row.currentTreatment :
      scope === "next" ? row.nextTreatment : [row.currentTreatment, row.nextTreatment, row.doctorName, albumName(row.album)].join(" ");
    return normalize(text).includes(query);
  }).sort((a, b) => (ascending ? 1 : -1) * (a.date.localeCompare(b.date) || Date.parse(a.createdAt) - Date.parse(b.createdAt)));

  const columns: Column<Entry>[] = [
    { key: "date", header: "Thời gian", width: "16%", sortable: true, render: row =>
      <div className="py-2"><time dateTime={row.date}>{displayDate(row.date)}</time>
        {row.album && <p className="mt-1 text-xs text-slate-500">{albumName(row.album)}</p>}
      </div> },
    { key: "doctorName", header: "Y bác sĩ", width: "20%", render: row => row.doctorName
      ? <span className="inline-block rounded-md bg-sky-50 px-2 py-1 text-xs font-medium text-sky-800 ring-1 ring-inset ring-sky-200">{row.doctorName}</span>
      : "—" },
    { key: "currentTreatment", header: "Điều trị lần này", width: "26%", render: row =>
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{row.currentTreatment || "—"}</p> },
    { key: "nextTreatment", header: "Điều trị lần tới", render: row =>
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{row.nextTreatment || "—"}</p> },
  ];
  if (canEdit) columns.push({
    key: "actions", header: "Thao tác", align: "right", width: "112px",
    render: entry => (
      <div className="flex justify-end gap-2">
        <button type="button" aria-label="Sửa lần điều trị" title="Sửa" onClick={() => setPanel({ mode: "form", entry })}
          className="grid size-8 cursor-pointer place-items-center rounded-lg bg-teal-800 text-white hover:bg-teal-900">
          <Pencil className="size-4" />
        </button>
        <button type="button" aria-label="Xóa lần điều trị" title="Xóa" onClick={() => setPanel({ mode: "delete", entry })}
          className="grid size-8 cursor-pointer place-items-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50">
          <Trash2 className="size-4" />
        </button>
      </div>
    ),
  });

  const isFiltered = !!(search || from || to);
  return (
    <section aria-label="Quá trình điều trị" className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-auto items-center rounded-lg border border-slate-300 bg-white text-sm sm:max-w-md">
          <select aria-label="Tìm theo" className="max-w-40 rounded-l-lg border-r border-slate-200 bg-slate-50 px-3 py-2.5"
            value={scope} onChange={e => setScope(e.target.value)}>
            <option value="all">Quá trình</option><option value="doctor">Y bác sĩ</option>
            <option value="current">Điều trị lần này</option><option value="next">Điều trị lần tới</option>
          </select>
          <Search className="ml-3 size-4 shrink-0 text-slate-500" />
          <input type="search" aria-label="Tìm quá trình điều trị" className="min-w-0 flex-1 rounded-r-lg px-2 py-2.5"
            placeholder="Tìm kiếm…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-2 text-slate-600">Từ ngày
            <input type="date" className={field} max={to || undefined} value={from} onChange={e => setFrom(e.target.value)} />
          </label>
          <label className="flex items-center gap-2 text-slate-600">Đến ngày
            <input type="date" className={field} min={from || undefined} value={to} onChange={e => setTo(e.target.value)} />
          </label>
        </div>
        {isFiltered && <button type="button" className="text-sm font-medium text-teal-800 underline" onClick={clearFilters}>Xóa bộ lọc</button>}
        {canEdit && <button type="button" disabled={loading || !!error} onClick={() => setPanel({ mode: "form" })}
          className="ml-auto inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-teal-800 px-4 text-sm font-semibold text-white hover:bg-teal-900 disabled:opacity-50">
          <Plus className="size-4" />Thêm
        </button>}
      </div>
      {from && to && from > to && <p role="alert" className="text-sm text-red-700">Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.</p>}
      <DataTable columns={columns} data={filtered} keyExtractor={row => row.id} minWidth="800px"
        sortColumn="date" sortDirection={ascending ? "asc" : "desc"} onSort={() => setAscending(v => !v)}
        isLoading={loading} error={error} onRetry={() => { setLoading(true); setError(""); setRevision(r => r + 1); }}
        emptyTitle="Chưa có lần điều trị nào" emptyDescription="Các lần điều trị của bệnh nhân tại chi nhánh này sẽ hiển thị ở đây."
        isFiltered={isFiltered} onClearFilter={clearFilters} />
      {canEdit && panel?.mode === "form" && <ProgressForm patient={patient} entry={panel.entry}
        onClose={() => setPanel(null)} onSaved={saved => {
          setEntries(rows => [saved, ...rows.filter(row => row.id !== saved.id)]);
          clearFilters();
          setPanel(null);
          showToast(panel.entry ? "Đã cập nhật lần điều trị." : "Đã thêm lần điều trị.", "success");
        }} />}
      {canEdit && panel?.mode === "delete" && <ConfirmDialog isOpen isLoading={deleting}
        title="Xóa lần điều trị?" description={`Xóa lần điều trị ngày ${displayDate(panel.entry.date)} của ${patient.fullName}? Thao tác này không thể hoàn tác.`}
        confirmLabel="Xác nhận xóa" cancelLabel="Giữ lại" onConfirm={remove} onClose={() => { if (!deleting) setPanel(null); }} />}
    </section>
  );
}
