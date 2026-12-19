"use client";

import React, { useState, useEffect } from "react";
import { Drawer } from "@/components/ui/drawer";
import type { ToothCondition, ToothConditionType, ToothSurface } from "@/types/patient";

interface ToothModalProps {
  isOpen: boolean;
  onClose: () => void;
  toothNumber: number | null;
  toothName: string;
  initialCondition?: ToothCondition | null;
  onSave: (toothNumber: number, data: { condition: ToothConditionType; surfaces: ToothSurface[]; notes: string }) => Promise<void>;
}

const CONDITION_OPTIONS: { type: ToothConditionType; label: string; description: string }[] = [
  { type: "healthy", label: "Khỏe mạnh", description: "Răng bình thường, chưa can thiệp" },
  { type: "caries", label: "Sâu răng", description: "Tổn thương mất mô khoáng men/ngà" },
  { type: "filled", label: "Đã trám", description: "Đã phục hồi bằng Composite hoặc GIC" },
  { type: "crown", label: "Bọc răng sứ", description: "Mão toàn sứ, Zirconia hoặc kim loại" },
  { type: "bridge", label: "Cầu răng", description: "Cầu sứ 3 đơn vị thay thế răng mất" },
  { type: "root_canal", label: "Điều trị tủy", description: "Đã nội nha bít ống tủy" },
  { type: "extracted", label: "Đã nhổ / Mất răng", description: "Răng đã bị nhổ hoặc mất bẩm sinh" },
  { type: "implant", label: "Cấy ghép Implant", description: "Trụ Implant phục hình thay thế chân răng" }
];

const SURFACES: { code: ToothSurface; label: string; fullTerm: string }[] = [
  { code: "O", label: "O - Nhai / Bờ cắn", fullTerm: "Occlusal / Incisal" },
  { code: "M", label: "M - Mặt gần", fullTerm: "Mesial (hướng về giữa)" },
  { code: "D", label: "D - Mặt xa", fullTerm: "Distal (hướng ra sau)" },
  { code: "B", label: "B - Mặt ngoài", fullTerm: "Buccal / Labial (hướng ra má/môi)" },
  { code: "L", label: "L - Mặt trong", fullTerm: "Lingual / Palatal (hướng lưỡi/vòm miệng)" }
];

export function ToothModal({
  isOpen,
  onClose,
  toothNumber,
  toothName,
  initialCondition,
  onSave
}: ToothModalProps) {
  const [condition, setCondition] = useState<ToothConditionType>("healthy");
  const [surfaces, setSurfaces] = useState<ToothSurface[]>([]);
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (initialCondition) {
      setCondition(initialCondition.condition);
      setSurfaces(initialCondition.surfaces || []);
      setNotes(initialCondition.notes || "");
    } else {
      setCondition("healthy");
      setSurfaces([]);
      setNotes("");
    }
  }, [initialCondition, isOpen]);

  if (!isOpen || toothNumber === null) return null;

  const close = () => {
    if (!isSaving) onClose();
  };

  const toggleSurface = (code: ToothSurface) => {
    setSurfaces((prev) =>
      prev.includes(code) ? prev.filter((s) => s !== code) : [...prev, code]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSave(toothNumber, {
        condition,
        surfaces,
        notes: notes.trim()
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetHealthy = async () => {
    setIsSaving(true);
    try {
      await onSave(toothNumber, {
        condition: "healthy",
        surfaces: [],
        notes: ""
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Drawer
      isOpen
      onClose={close}
      title={`Răng ${toothNumber} · ${toothName || `Răng số ${toothNumber}`}`}
      description="Ký hiệu FDI tiêu chuẩn quốc tế · Chọn tình trạng và mặt răng can thiệp"
      placement="center"
      width="wide"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            disabled={isSaving}
            onClick={handleResetHealthy}
            className="order-2 min-h-11 w-full rounded-[var(--radius)] border border-[var(--color-border)] px-3 text-[length:var(--text-sm)] font-medium text-[var(--color-text-muted)] transition hover:bg-[var(--color-bg)] hover:text-[var(--color-text)] disabled:opacity-50 sm:order-none sm:w-auto cursor-pointer"
          >
            Đặt lại Khỏe mạnh
          </button>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <button
              type="button"
              disabled={isSaving}
              onClick={close}
              className="min-h-11 flex-1 rounded-[var(--radius)] border border-[var(--color-border)] px-4 text-[length:var(--text-sm)] font-medium text-[var(--color-text)] transition hover:bg-[var(--color-bg)] disabled:opacity-50 sm:flex-none cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              form="tooth-condition-form"
              disabled={isSaving}
              className="min-h-11 flex-1 rounded-[var(--radius)] bg-[var(--color-primary)] px-4 text-[length:var(--text-sm)] font-semibold text-[var(--color-primary-contrast)] transition hover:bg-[var(--color-primary-hover)] disabled:opacity-50 sm:flex-none cursor-pointer"
            >
              {isSaving ? "Đang lưu…" : "Lưu tình trạng"}
            </button>
          </div>
        </div>
      }
    >
      <form id="tooth-condition-form" onSubmit={handleSave} className="space-y-5">
        {/* 1. Chọn tình trạng răng */}
        <fieldset>
          <legend className="mb-2 text-[length:var(--text-sm)] font-semibold text-[var(--color-text)]">
            Tình trạng răng <span className="text-[var(--color-danger)]" aria-hidden="true">*</span>
          </legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {CONDITION_OPTIONS.map((opt) => {
              const isSelected = condition === opt.type;
              return (
                <label
                  key={opt.type}
                  className={`flex min-h-11 cursor-pointer items-start gap-2.5 rounded-[var(--radius)] border p-3 transition ${
                    isSelected
                      ? "border-[var(--color-primary)] bg-[var(--status-info-bg)]/40 ring-1 ring-[var(--color-primary)]"
                      : "border-[var(--color-border)] hover:bg-[var(--color-bg)]"
                  }`}
                >
                  <input
                    type="radio"
                    name="tooth-condition"
                    value={opt.type}
                    checked={isSelected}
                    onChange={() => setCondition(opt.type)}
                    disabled={isSaving}
                    className="mt-0.5 size-4 shrink-0 accent-[var(--color-primary)]"
                  />
                  <span className="min-w-0">
                    <span className="block text-[length:var(--text-sm)] font-medium text-[var(--color-text)]">
                      {opt.label}
                    </span>
                    <span className="block text-[length:var(--text-xs)] text-[var(--color-text-muted)]">
                      {opt.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* 2. Mặt răng can thiệp */}
        {condition !== "extracted" && condition !== "healthy" && (
          <fieldset className="border-t border-[var(--color-border)] pt-4">
            <legend className="mb-1 text-[length:var(--text-sm)] font-semibold text-[var(--color-text)]">
              Các mặt răng can thiệp (5 mặt giải phẫu)
            </legend>
            <p className="mb-2 text-[length:var(--text-xs)] text-[var(--color-text-muted)]">
              Chọn các mặt bị sâu, trám hoặc cần chỉ định phục hình
            </p>
            <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:grid-cols-3">
              {SURFACES.map((surf) => {
                const isChecked = surfaces.includes(surf.code);
                return (
                  <label
                    key={surf.code}
                    className={`flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-[var(--radius)] border p-2.5 text-[length:var(--text-xs)] font-medium transition ${
                      isChecked
                        ? "border-[var(--color-primary)] bg-[var(--status-info-bg)] font-semibold text-[var(--color-text)]"
                        : "border-[var(--color-border)] text-[var(--color-text-muted)] hover:bg-[var(--color-bg)]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSurface(surf.code)}
                      disabled={isSaving}
                      className="size-4 shrink-0 rounded border-[var(--color-border-input)] accent-[var(--color-primary)]"
                    />
                    <span className="min-w-0">{surf.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        {/* 3. Ghi chú chẩn đoán lâm sàng */}
        <div className="border-t border-[var(--color-border)] pt-4">
          <label htmlFor="tooth-notes" className="mb-1 block text-[length:var(--text-sm)] font-semibold text-[var(--color-text)]">
            Ghi chú chẩn đoán lâm sàng
          </label>
          <textarea
            id="tooth-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={isSaving}
            placeholder="Ví dụ: Trám xoang II Composite, theo dõi phản ứng tủy sau 2 tuần..."
            className="w-full rounded-[var(--radius)] border border-[var(--color-border-input)] bg-[var(--color-surface)] px-3 py-2 text-[length:var(--text-sm)] text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-focus)]"
          />
        </div>
      </form>
    </Drawer>
  );
}
