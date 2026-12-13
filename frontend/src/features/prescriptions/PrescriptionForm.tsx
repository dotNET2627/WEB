"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { patientService } from "@/services/patient-service";
import { prescriptionService, type Prescription, type PrescriptionCatalogItem, type PrescriptionLine } from "@/services/prescription-service";
import type { PatientListItem } from "@/types/patient";
import { buttonClass, fieldClass, panelClass, primaryClass } from "./styles";

function blankLine(key: number) {
  return { key, inventoryItemId: null, name: "", unit: "", quantity: 1, dosage: "", instructions: "" };
}

export function PrescriptionForm({ patientId, appointmentId, draft, onClose, onSaved }: {
  patientId: string;
  appointmentId: string | null;
  draft?: Prescription;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [diagnosis, setDiagnosis] = useState(draft?.diagnosis ?? "");
  const [notes, setNotes] = useState(draft?.notes ?? "");
  const [chosenPatientId, setChosenPatientId] = useState(patientId);
  const effectivePatientId = patientId || chosenPatientId;
  const [lines, setLines] = useState(() => draft?.lines.map((line, key) => ({ ...line, key })) ?? [blankLine(0)]);
  const counter = useRef(lines.length);
  const [search, setSearch] = useState("");
  const [catalog, setCatalog] = useState<PrescriptionCatalogItem[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      prescriptionService.catalog(search.trim(), controller.signal).then((items) => {
        if (controller.signal.aborted) return;
        setCatalog(items);
        setCatalogError("");
      }).catch((cause: Error) => {
        if (controller.signal.aborted) return;
        setCatalog([]);
        setCatalogError(cause.message);
      });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search]);

  function patchLine(key: number, patch: Partial<PrescriptionLine>) {
    setLines((current) => current.map((line) => line.key === key ? { ...line, ...patch } : line));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!effectivePatientId) {
      setError("Vui lòng chọn bệnh nhân.");
      return;
    }
    setSaving(true);
    try {
      const input = {
        appointmentId: draft ? draft.appointmentId : appointmentId,
        diagnosis,
        notes,
        lines: lines.map(({ inventoryItemId, name, unit, quantity, dosage, instructions }) => ({
          inventoryItemId, name, unit, quantity, dosage, instructions
        }))
      };
      if (draft) {
        await prescriptionService.update(effectivePatientId, draft.id, input);
        onSaved(draft.id);
      } else {
        const created = await prescriptionService.create(effectivePatientId, input);
        onSaved(created.id);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không lưu được đơn thuốc.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className={`${panelClass} p-5`} onSubmit={(event) => void save(event)}>
      <fieldset className="space-y-5" disabled={saving}>
        <legend className="mb-3 text-lg font-semibold">{draft ? "Sửa đơn nháp" : "Tạo đơn thuốc"}</legend>
        {!draft && !patientId && (
          <div className="space-y-1">
            <span className="text-sm font-medium">Bệnh nhân</span>
            <SearchableSelect<PatientListItem>
              value={chosenPatientId}
              onChange={setChosenPatientId}
              placeholder="Tìm bệnh nhân (tên, mã, SĐT)..."
              minSearchLength={1}
              debounceMs={300}
              maxResults={20}
              searchFn={async (query) => {
                const result = await patientService.getPatients({ page: 1, pageSize: 20, search: query });
                return result.items.map((patient) => ({
                  value: patient.id,
                  label: `${patient.patientCode ? `[${patient.patientCode}] ` : ""}${patient.fullName}${patient.phoneNumber ? ` (${patient.phoneNumber})` : ""}`,
                  data: patient,
                }));
              }}
              getOptionLabel={(option) => option.label}
              getOptionKey={(option) => option.value}
            />
          </div>
        )}
        <label className="block space-y-1 text-sm font-medium">
          <span>Chẩn đoán</span>
          <textarea required maxLength={1000} className={fieldClass} value={diagnosis} onChange={(event) => setDiagnosis(event.target.value)} />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          <span>Ghi chú đơn thuốc</span>
          <textarea maxLength={2000} className={fieldClass} value={notes} onChange={(event) => setNotes(event.target.value)} />
        </label>
        <div className="space-y-3 border-t border-[var(--color-border)] pt-4">
          <label className="block space-y-1 text-sm font-medium">
            <span>Tìm trong danh mục kho chi nhánh</span>
            <input maxLength={200} className={fieldClass} value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          {catalogError && <p role="alert" className="text-sm text-red-700">{catalogError}</p>}
          {lines.map((line, index) => (
            <fieldset key={line.key} className="grid gap-3 rounded-[var(--radius)] border border-[var(--color-border)] p-3 sm:grid-cols-2">
              <legend className="px-1 text-sm font-semibold">Thuốc {index + 1}</legend>
              <label className="block space-y-1 text-sm font-medium sm:col-span-2">
                <span>Nguồn thuốc</span>
                <select
                  className={fieldClass}
                  value={line.inventoryItemId ?? ""}
                  onChange={(event) => {
                    const item = catalog.find((entry) => entry.id === event.target.value);
                    patchLine(line.key, { inventoryItemId: item?.id ?? null, name: item?.name ?? "", unit: item?.unit ?? "" });
                  }}
                >
                  <option value="">Thuốc ngoài kho</option>
                  {line.inventoryItemId && !catalog.some((item) => item.id === line.inventoryItemId) && (
                    <option value={line.inventoryItemId}>{line.name} · {line.unit}</option>
                  )}
                  {catalog.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name} · {item.unit}</option>)}
                </select>
              </label>
              {!line.inventoryItemId && (
                <>
                  <label className="block space-y-1 text-sm font-medium">
                    <span>Tên thuốc</span>
                    <input className={fieldClass} required maxLength={200} value={line.name} onChange={(event) => patchLine(line.key, { name: event.target.value })} />
                  </label>
                  <label className="block space-y-1 text-sm font-medium">
                    <span>Đơn vị tính</span>
                    <input className={fieldClass} required maxLength={50} value={line.unit} onChange={(event) => patchLine(line.key, { unit: event.target.value })} />
                  </label>
                </>
              )}
              <label className="block space-y-1 text-sm font-medium">
                <span>Số lượng {line.inventoryItemId ? `(${line.unit})` : ""}</span>
                <input className={fieldClass} type="number" required min={1} max={2147483647} value={line.quantity || ""} onChange={(event) => patchLine(line.key, { quantity: Number(event.target.value) })} />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                <span>Liều dùng</span>
                <input className={fieldClass} required maxLength={500} value={line.dosage} onChange={(event) => patchLine(line.key, { dosage: event.target.value })} />
              </label>
              <label className="block space-y-1 text-sm font-medium sm:col-span-2">
                <span>Hướng dẫn sử dụng</span>
                <input className={fieldClass} maxLength={1000} value={line.instructions ?? ""} onChange={(event) => patchLine(line.key, { instructions: event.target.value })} />
              </label>
              {lines.length > 1 && (
                <button type="button" className={`${buttonClass} w-fit`} onClick={() => setLines((current) => current.filter(({ key }) => key !== line.key))}>
                  Bỏ thuốc {index + 1}
                </button>
              )}
            </fieldset>
          ))}
          <button type="button" className={buttonClass} disabled={lines.length >= 50} onClick={() => {
            const line = blankLine(counter.current++);
            setLines((current) => [...current, line]);
          }}>Thêm thuốc</button>
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={primaryClass}>{saving ? "Đang lưu…" : "Lưu nháp"}</button>
          <button type="button" className={buttonClass} onClick={onClose}>Đóng biểu mẫu</button>
        </div>
      </fieldset>
    </form>
  );
}
