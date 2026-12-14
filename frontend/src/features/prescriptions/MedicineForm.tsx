"use client";

import { useState, type FormEvent } from "react";
import { Drawer } from "@/components/ui/drawer";
import { medicineService, type Medicine } from "@/services/prescription-service";
import { MedicineDescription } from "./MedicineDescription";
import { buttonClass, fieldClass, primaryClass } from "./styles";

const fields = [
  { key: "category", label: "Danh mục", max: 100, options: ["Kháng sinh", "Giảm đau", "Kháng viêm", "Sát khuẩn", "Gây tê", "Vitamin và khoáng chất", "Khác"] },
  { key: "unit", label: "Đơn vị", max: 50, options: ["Viên", "Gói", "Chai", "Lọ", "Ống", "Tuýp", "Hộp", "Vỉ", "ml", "g"] },
  { key: "route", label: "Cách dùng", max: 100, options: ["Uống", "Bôi", "Súc miệng", "Ngậm", "Xịt", "Tiêm", "Dùng ngoài"] },
] as const;

function Choice({ field, items, initial }: { field: typeof fields[number]; items: Medicine[]; initial?: string }) {
  const [custom, setCustom] = useState(false);
  const options = [...new Set([...field.options, ...items.map(row => row[field.key])])];
  return (
    <div className="space-y-1">
      <label htmlFor={field.key} className="text-sm font-medium"><span className="text-red-600">*</span> {field.label}</label>
      {custom ? (
        <div className="flex gap-2">
          <input autoFocus id={field.key} name={field.key} required pattern=".*\S.*" maxLength={field.max} className={fieldClass}
            placeholder={"Nhập " + field.label.toLowerCase()} />
          <button type="button" className={buttonClass + " shrink-0"} onClick={() => setCustom(false)}>Chọn lại</button>
        </div>
      ) : (
        <select id={field.key} name={field.key} required defaultValue={initial ?? ""} className={fieldClass}
          onChange={e => { if (e.target.selectedIndex === options.length + 1) setCustom(true); }}>
          <option value="" disabled>Chọn {field.label.toLowerCase()}</option>
          {options.map(option => <option key={option}>{option}</option>)}
          <option value="">+ Nhập mới</option>
        </select>
      )}
    </div>
  );
}

export function MedicineForm({ medicine, items, readOnly, onClose, onSaved }: {
  medicine?: Medicine;
  items: Medicine[];
  readOnly: boolean;
  onClose: () => void;
  onSaved: (saved: Medicine) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || readOnly) return;
    const form = new FormData(event.currentTarget);
    const get = (key: string) => String(form.get(key) ?? "").trim();
    if (get("descriptionHtml").length > 30000) {
      setError("Mô tả quá dài. Vui lòng rút gọn nội dung hoặc bớt định dạng.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await medicineService.save({
        name: get("name"), category: get("category"), unit: get("unit"), route: get("route"),
        instructions: get("instructions"), descriptionHtml: get("descriptionHtml"),
      }, medicine?.id);
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không lưu được thuốc. Vui lòng thử lại.");
      setSaving(false);
    }
  }

  return (
    <Drawer isOpen width="wide" title={readOnly ? "Thông tin thuốc" : medicine ? "Chỉnh sửa loại thuốc" : "Thêm loại thuốc"}
      onClose={() => { if (!saving) onClose(); }}
      footer={
        <div className="w-full space-y-2">
          {error && <p role="alert" className="text-center text-sm text-red-700">{error}</p>}
          <div className="flex justify-center gap-3">
            {!readOnly && <button form="medicine-form" type="submit" disabled={saving} className={primaryClass + " min-w-28"}>
              {saving ? "Đang lưu…" : "Lưu"}
            </button>}
            <button type="button" className={buttonClass + " min-w-28"} disabled={saving} onClick={onClose}>Đóng</button>
          </div>
        </div>
      }>
      <form id="medicine-form" onSubmit={submit}>
        <fieldset disabled={saving || readOnly} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium">
              <span className="block"><span className="text-red-600">*</span> Tên</span>
              <input name="name" className={fieldClass} defaultValue={medicine?.name} required maxLength={200}
                placeholder="Tên" pattern=".*\S.*" />
            </label>
            {fields.map(field => <Choice key={field.key} field={field} items={items} initial={medicine?.[field.key]} />)}
          </div>
          <label className="block space-y-1 text-sm font-medium">
            <span>Cách sử dụng</span>
            <textarea className={fieldClass + " min-h-24 font-normal"} name="instructions" maxLength={2000}
              defaultValue={medicine?.instructions} />
          </label>
          <MedicineDescription initial={medicine?.descriptionHtml ?? ""} readOnly={readOnly || saving} />
        </fieldset>
      </form>
    </Drawer>
  );
}
