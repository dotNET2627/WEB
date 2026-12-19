"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Inbox, Plus, Trash2 } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useAuth } from "@/hooks/useAuth";
import { clinicDate } from "@/lib/format";
import { doctorService } from "@/services/doctor-service";
import { patientService } from "@/services/patient-service";
import { prescriptionService, type Directions, type Prescription, type PrescriptionLine } from "@/services/prescription-service";
import { MedicinePicker, useMedicineOptions } from "./MedicinePicker";
import type { PatientListItem, TreatmentProgressEntry } from "@/types/patient";
import { buttonClass, fieldClass, primaryClass } from "./styles";

type Row = PrescriptionLine & { key: number; directions: Directions };
const emptyDirections = { route: "", perDay: "", perDose: "", duration: "" };
const input = fieldClass + " min-w-0 px-2";
const columns = [
  ["route", "Cách dùng", "Cách dùng"],
  ["perDay", "Mỗi ngày", "Số lần"],
  ["perDose", "Mỗi lần", "Liều dùng"],
  ["duration", "Dùng trong", "Thời gian"],
] as const;

function newRow(key: number, line?: PrescriptionLine): Row {
  return {
    key, inventoryItemId: line?.inventoryItemId ?? null, name: line?.name ?? "",
    unit: line?.unit ?? "", quantity: line?.quantity ?? 1, instructions: line?.instructions ?? "",
    dosage: line?.dosage ?? "",
    directions: line?.directions ?? { ...emptyDirections, perDose: line?.dosage ?? "" },
  };
}

function MedicineName({ row, patch, catalog }: {
  row: Row;
  patch: (changes: Partial<Row>) => void;
  catalog: ReturnType<typeof useMedicineOptions>;
}) {
  const [manual, setManual] = useState(!row.inventoryItemId && !!row.name);
  if (manual) return (
    <div className="space-y-1.5">
      <input className={input} aria-label="Tên thuốc ngoài kho" required maxLength={200} autoComplete="off"
        placeholder="Tên thuốc ngoài kho" value={row.name} onChange={e => patch({ name: e.target.value })} />
      <div className="flex items-center gap-2">
        <input aria-label="Đơn vị tính" placeholder="Đơn vị" required maxLength={50} className={input}
          value={row.unit} onChange={e => patch({ unit: e.target.value })} />
        <button type="button" className="shrink-0 text-xs font-medium text-teal-700 hover:underline"
          onClick={() => { setManual(false); patch(newRow(row.key)); }}>Chọn từ danh mục</button>
      </div>
    </div>
  );
  return (
    <div className="space-y-1.5">
      <MedicinePicker catalog={catalog} selectedId={row.inventoryItemId} name={row.name}
        onPick={item => patch({
          ...newRow(row.key), inventoryItemId: item.id, name: item.name, unit: item.unit,
          directions: { ...emptyDirections, route: item.route ?? "" },
        })}
        onExternal={name => { setManual(true); patch({ ...newRow(row.key), name }); }} />
      {row.inventoryItemId && <span className="block text-xs text-teal-700">Đơn vị · {row.unit}</span>}
    </div>
  );
}

export function PrescriptionForm({ patientId, patientName, appointmentId, draft, progress, onClose, onSaved }: {
  patientId: string;
  patientName?: string;
  appointmentId: string | null;
  draft?: Prescription;
  progress?: TreatmentProgressEntry[];
  onClose: () => void;
  onSaved: (id: string, updatedStock: boolean) => void;
}) {
  const { user, hasPermission } = useAuth();
  const clinicId = user?.activeClinicId ?? undefined;
  const canList = hasPermission("doctors.read");
  const [chosenId, setChosenId] = useState(patientId);
  const [progressId, setProgressId] = useState(draft?.treatmentProgressId ?? "");
  const [visits, setVisits] = useState<TreatmentProgressEntry[]>([]);
  const [visitError, setVisitError] = useState(false);
  const [doctorId, setDoctorId] = useState(draft?.doctorId ?? draft?.header?.requestedDoctorId ?? "");
  const [doctors, setDoctors] = useState(new Map<string, string>());
  const [doctorError, setDoctorError] = useState(false);
  const [date, setDate] = useState(() => draft?.header?.date ?? clinicDate(draft ? new Date(draft.createdAt) : new Date()));
  const [printDate, setPrintDate] = useState(draft?.header?.printDate ?? date);
  const [diagnosis, setDiagnosis] = useState(draft?.diagnosis ?? "");
  const [notes, setNotes] = useState(draft?.notes ?? "");
  const [rows, setRows] = useState<Row[]>(() => draft?.lines.map((line, key) => newRow(key, line)) ?? []);
  const counter = useRef(rows.length);
  const requestId = useRef<string | null>(null);
  const inStock = rows.some(row => !!row.inventoryItemId);
  const sync = !!draft?.stockPosted;
  const catalog = useMedicineOptions();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (progress || !chosenId) return;
    let active = true;
    patientService.getTreatmentProgress(chosenId).then(items => {
      if (active) setVisits(items);
    }).catch(() => { if (active) setVisitError(true); });
    return () => { active = false; };
  }, [chosenId, progress]);

  useEffect(() => {
    if (!canList || !clinicId) return;
    let active = true;
    async function load() {
      const names = new Map<string, string>();
      let matchedDoctorId: string | null = null;
      for (let page = 1; active; page++) {
        const result = await doctorService.getDoctors({ clinicId, page, pageSize: 100 });
        for (const doctor of result.items) {
          names.set(doctor.id, doctor.doctorName || doctor.email || doctor.medicalLicenseNumber);
          if (user?.id && doctor.userId === user.id) {
            matchedDoctorId = doctor.id;
          }
        }
        if (!result.items.length || page * 100 >= result.totalCount) break;
      }
      if (active) {
        setDoctors(names);
        if (!draft && matchedDoctorId) {
          setDoctorId((prev) => prev || matchedDoctorId!);
        }
      }
    }
    load().catch(() => { if (active) setDoctorError(true); });
    return () => { active = false; };
  }, [canList, clinicId]);

  const entries = progress ?? visits;
  const names = new Map(doctors);
  for (const visit of entries) {
    if (visit.doctorId && visit.doctorName && !names.has(visit.doctorId)) names.set(visit.doctorId, visit.doctorName);
  }
  if (doctorId && !names.has(doctorId)) names.set(doctorId, draft?.doctorName || draft?.requestedDoctorName || "Bác sĩ đã chọn");

  function patch(key: number, changes: Partial<Row>) {
    setRows(current => current.map(row => row.key === key ? { ...row, ...changes } : row));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!chosenId) return setError("Vui lòng chọn bệnh nhân.");
    if (!rows.length) return setError("Vui lòng thêm ít nhất một thuốc.");
    if (rows.some(row => !row.name.trim() || row.name.length > 200 || !row.unit.trim() || !row.directions.perDose.trim())) {
      return setError("Kiểm tra tên thuốc, đơn vị và liều dùng mỗi lần.");
    }
    setSaving(true);
    setError("");
    try {
      const input = {
        appointmentId, treatmentProgressId: progressId || null, diagnosis, notes,
        header: { date, printDate, requestedDoctorId: doctorId || null },
        lines: rows.map(({ inventoryItemId, name, unit, quantity, dosage, directions, instructions }) => {
          // Keep free-text dosage intact when editing an older prescription.
          const legacy = dosage && dosage === directions.perDose && !directions.route && !directions.perDay && !directions.duration;
          return { inventoryItemId, name, unit, quantity, instructions, dosage: legacy ? dosage : "",
            directions: legacy ? null : directions };
        }),
      };
      if (draft) {
        await prescriptionService.update(chosenId, draft.id, input);
        onSaved(draft.id, sync);
      } else {
        requestId.current ??= crypto.randomUUID();
        const created = await prescriptionService.create(chosenId, { ...input, requestId: requestId.current });
        onSaved(created.id, sync);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được đơn thuốc.");
      setSaving(false);
    }
  }

  return (
    <Drawer isOpen width="full" title={draft ? "Chỉnh sửa đơn thuốc" : "Thêm đơn thuốc"}
      description={patientName ?? draft?.patientName} onClose={() => { if (!saving) onClose(); }}
      footer={<div className="w-full space-y-2">
        {error && <p role="alert" className="text-center text-sm text-red-700">{error}</p>}
        {(sync || inStock) && <p className="text-center text-sm text-slate-600">
          {sync ? "Khi lưu, kho chỉ điều chỉnh phần số lượng thay đổi."
            : "Lưu đơn chưa trừ tồn kho. Khi giao thuốc, chọn Xuất kho tại tab Dụng cụ vật liệu."}
        </p>}
        <div className="flex justify-center gap-4">
          <button form="prescription-form" disabled={saving} className={primaryClass + " min-w-32"} type="submit">{saving ? "Đang lưu…" : "Lưu"}</button>
          <button disabled={saving} type="button" className={buttonClass + " min-w-32"} onClick={onClose}>Đóng</button>
        </div>
      </div>}>
      <form id="prescription-form" onSubmit={save}>
        <fieldset className="min-w-0 space-y-5 [@media(max-height:800px)]:space-y-3" disabled={saving}>
          {!patientId && <div className="space-y-1">
            <span className="text-sm font-medium">Bệnh nhân</span>
            <SearchableSelect<PatientListItem> value={chosenId} placeholder="Tìm bệnh nhân" minSearchLength={1}
              onChange={id => { setChosenId(id); setProgressId(""); setVisits([]); setVisitError(false); setDoctorId(""); }}
              searchFn={async search => {
                const result = await patientService.getPatients({ page: 1, pageSize: 20, search });
                return result.items.map(patient => ({ value: patient.id, label: [patient.patientCode, patient.fullName].filter(Boolean).join(" · "), data: patient }));
              }} getOptionLabel={option => option.label} getOptionKey={option => option.value} />
          </div>}
          <div className="grid min-w-0 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <label className="min-w-0 space-y-1.5">
              <span className="block font-medium">Quá trình điều trị</span>
              <select className={fieldClass} value={progressId} onChange={e => setProgressId(e.target.value)}>
                <option value="">Chọn lần điều trị</option>
                {progressId && !entries.some(entry => entry.id === progressId) && <option value={progressId}>Lần điều trị đã liên kết</option>}
                {entries.map(entry => <option key={entry.id} value={entry.id}>
                  {[entry.date.split("-").reverse().join("/"), entry.doctorName, entry.currentTreatment].filter(Boolean).join(" · ")}
                </option>)}
              </select>
              {visitError && <span className="text-xs text-amber-800">Không tải được quá trình điều trị.</span>}
            </label>
            <label className="min-w-0 space-y-1.5">
              <span className="block font-medium">Y bác sĩ kê đơn</span>
              <select className={fieldClass} value={doctorId} disabled={!!draft?.doctorId} onChange={e => setDoctorId(e.target.value)}>
                <option value="">Chọn y bác sĩ</option>
                {[...names].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
              {doctorError && <span className="text-xs text-amber-800">Không tải được danh sách bác sĩ.</span>}
            </label>
            <label className="min-w-0 space-y-1.5">
              <span className="block font-medium"><span className="text-red-600">*</span> Thời gian</span>
              <input type="date" required className={fieldClass} value={date} onChange={e => setDate(e.target.value)} />
            </label>
            <label className="min-w-0 space-y-1.5">
              <span className="block font-medium"><span className="text-red-600">*</span> Thời gian in đơn</span>
              <input type="date" required className={fieldClass} value={printDate} onChange={e => setPrintDate(e.target.value)} />
            </label>
          </div>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Chẩn đoán</span>
            <textarea aria-label="Chẩn đoán" className={fieldClass + " block min-h-24 [@media(max-height:800px)]:min-h-16"} placeholder="Chẩn đoán" maxLength={1000}
              required value={diagnosis} onChange={e => setDiagnosis(e.target.value)} />
          </label>
          <section className="min-w-0 space-y-2 text-sm">
            <h3 className="font-medium">Danh sách thuốc</h3>
            <div className="relative overflow-hidden rounded-lg border border-slate-200">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[970px] table-fixed text-left text-sm">
                  <thead className="bg-slate-50 text-slate-800">
                    <tr className="[&>th]:px-2 [&>th]:py-3 [&>th]:font-semibold">
                      <th className="w-[25%]">Tên</th><th className="w-[9%]">Số lượng</th>
                      {columns.map(([key, label]) => <th key={key}>{label}</th>)}
                      <th className="w-[16%]">Ghi chú</th><th className="w-11"><span className="sr-only">Thao tác</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {!rows.length && <tr><td colSpan={8} className="py-7 text-center text-slate-500 [@media(max-height:800px)]:py-2">
                      <Inbox className="mx-auto mb-2 size-9 text-slate-300" aria-hidden="true" />Chưa có thuốc
                    </td></tr>}
                    {rows.map((row, index) => (
                      <tr key={row.key} className="align-top [&>td]:px-2 [&>td]:py-3">
                        <td><MedicineName row={row} catalog={catalog} patch={changes => patch(row.key, changes)} /></td>
                        <td><input className={input} aria-label="Số lượng" type="number" required min={1} max={2147483647}
                          value={row.quantity || ""} onChange={e => patch(row.key, { quantity: Number(e.target.value) })} /></td>
                        {columns.map(([key, label, placeholder]) => (
                          <td key={key}><input className={input} aria-label={label} placeholder={placeholder}
                            required={key === "perDose"} maxLength={key === "perDose" ? 500 : 100} value={row.directions[key] ?? ""}
                            onChange={e => patch(row.key, { directions: { ...row.directions, [key]: e.target.value } })} /></td>
                        ))}
                        <td><input aria-label="Ghi chú" className={input} maxLength={1000} placeholder="Ghi chú"
                          value={row.instructions ?? ""} onChange={e => patch(row.key, { instructions: e.target.value })} /></td>
                        <td><button type="button" aria-label={"Xóa thuốc " + (index + 1)}
                          className="rounded-md px-1 py-2.5 text-red-600 hover:bg-red-50"
                          onClick={() => setRows(current => current.filter(item => item.key !== row.key))}>
                          <Trash2 className="size-4" />
                        </button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="bg-slate-50 p-2">
                <button type="button" className="flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 bg-white py-2 font-medium text-teal-800 hover:border-teal-600 disabled:opacity-60"
                  disabled={rows.length >= 50} onClick={() => {
                    const row = newRow(counter.current++);
                    setRows(current => [...current, row]);
                    setError("");
                  }}>
                  <Plus className="size-4" /> Thêm thuốc
                </button>
              </div>
            </div>
          </section>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Ghi chú / Dặn dò về đơn thuốc</span>
            <textarea aria-label="Ghi chú / Dặn dò về đơn thuốc" className={fieldClass + " block min-h-24 [@media(max-height:800px)]:min-h-16"} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} />
          </label>
        </fieldset>
      </form>
    </Drawer>
  );
}
