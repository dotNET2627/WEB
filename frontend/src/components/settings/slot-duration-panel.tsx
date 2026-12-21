"use client";

import { useEffect, useMemo, useState } from "react";
import { Clock, Save } from "lucide-react";
import { clinicService } from "@/services/clinic-service";
import { useToast } from "@/components/ui/toast";
import type { Clinic } from "@/types/clinic";

const PRESET_MINUTES = [15, 20, 30, 45, 60] as const;

function buildPreviewSlots(minutes: number): string[] {
  const safe = Math.min(120, Math.max(10, Math.round(minutes || 30)));
  const startTotal = 8 * 60; // 08:00
  const endTotal = 12 * 60; // 12:00
  const slots: string[] = [];
  for (let current = startTotal; current + safe <= endTotal; current += safe) {
    const next = current + safe;
    const fmt = (total: number) =>
      `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
    slots.push(`${fmt(current)}–${fmt(next)}`);
  }
  return slots;
}

export function SlotDurationSettingPanel({
  fixedClinicId,
}: {
  fixedClinicId?: string | null;
}) {
  const { showToast } = useToast();
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [selectedClinicId, setSelectedClinicId] = useState<string>(fixedClinicId ?? "");
  const [minutes, setMinutes] = useState<number>(30);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const load = async () => {
      try {
        if (fixedClinicId) {
          const clinic = await clinicService.getClinicById(fixedClinicId);
          if (!active) return;
          setClinics([clinic]);
          setSelectedClinicId(clinic.id);
          setMinutes(clinic.appointmentSlotMinutes ?? 30);
        } else {
          const res = await clinicService.getClinics({ page: 1, pageSize: 100 });
          if (!active) return;
          setClinics(res.items);
          if (res.items.length > 0) {
            setSelectedClinicId((prev) => {
              const chosen = res.items.find((c) => c.id === prev) ?? res.items[0];
              setMinutes(chosen.appointmentSlotMinutes ?? 30);
              return chosen.id;
            });
          }
        }
      } catch {
        // Silent fallback if clinics cannot be loaded
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [fixedClinicId]);

  const selectedClinic = clinics.find((c) => c.id === selectedClinicId);

  const handleSelectClinic = (id: string) => {
    setSelectedClinicId(id);
    const clinic = clinics.find((c) => c.id === id);
    if (clinic) {
      setMinutes(clinic.appointmentSlotMinutes ?? 30);
    }
  };

  const previewSlots = useMemo(() => buildPreviewSlots(minutes), [minutes]);

  const handleSave = async () => {
    if (!selectedClinicId) return;
    if (!Number.isFinite(minutes) || minutes < 10 || minutes > 120) {
      showToast("Thời lượng mỗi ca khám phải từ 10 đến 120 phút.", "error");
      return;
    }

    setSaving(true);
    try {
      const updated = await clinicService.updateSlotDuration(selectedClinicId, Math.round(minutes));
      setClinics((prev) =>
        prev.map((c) =>
          c.id === updated.id ? { ...c, appointmentSlotMinutes: updated.appointmentSlotMinutes } : c
        )
      );
      setMinutes(updated.appointmentSlotMinutes);
      showToast(
        `Đã cập nhật thời lượng ca khám thành ${updated.appointmentSlotMinutes} phút.`,
        "success"
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : "Không thể cập nhật thời lượng ca khám.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className="w-full rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-5"
      aria-labelledby="slot-duration-title"
    >
      <header className="flex items-start gap-3 border-b border-[var(--color-border)] pb-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-[var(--radius)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
          <Clock size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="slot-duration-title" className="text-[length:var(--text-base)] font-semibold text-[var(--color-text)]">
            Thời lượng tự chia ca khám (khung giờ đặt lịch)
          </h2>
          <p className="mt-1 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
            Hệ thống sẽ tự động chia ca làm việc của bác sĩ thành các khung giờ khám nhỏ theo thời lượng cấu hình tại đây (từ 10 đến 120 phút).
          </p>
        </div>
      </header>

      {loading ? (
        <p className="mt-4 text-sm text-[var(--color-text-muted)]">Đang tải cấu hình chi nhánh…</p>
      ) : clinics.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--color-text-muted)]">Chưa có chi nhánh nào để cấu hình.</p>
      ) : (
        <div className="mt-4 space-y-4">
          {!fixedClinicId && clinics.length > 1 && (
            <label className="block max-w-md space-y-1.5 text-sm font-medium text-[var(--color-text)]">
              <span>Chi nhánh áp dụng</span>
              <select
                className="ui-field"
                value={selectedClinicId}
                onChange={(e) => handleSelectClinic(e.target.value)}
              >
                {clinics.map((clinic) => (
                  <option key={clinic.id} value={clinic.id}>
                    {clinic.name} ({clinic.appointmentSlotMinutes ?? 30} phút/ca)
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="space-y-2">
            <span className="block text-sm font-medium text-[var(--color-text)]">
              Chọn nhanh thời lượng
            </span>
            <div className="flex flex-wrap gap-2">
              {PRESET_MINUTES.map((preset) => {
                const active = minutes === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMinutes(preset)}
                    className={`rounded-lg border px-3.5 py-2 text-sm font-medium transition ${
                      active
                        ? "border-[var(--color-primary)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]"
                        : "border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] hover:bg-[var(--color-surface-muted)]"
                    }`}
                  >
                    {preset} phút
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="block w-48 space-y-1.5 text-sm font-medium text-[var(--color-text)]">
              <span>Hoặc nhập tùy chỉnh (phút)</span>
              <input
                type="number"
                min={10}
                max={120}
                step={5}
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
                className="ui-field"
              />
            </label>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !selectedClinic}
              className="ui-button-primary"
            >
              <Save size={16} aria-hidden="true" />
              {saving ? "Đang lưu…" : "Lưu thời lượng ca"}
            </button>
          </div>

          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-3.5">
            <p className="text-xs font-medium text-[var(--color-text-muted)]">
              Xem trước chia ca mẫu (Ca sáng 08:00 – 12:00 · {previewSlots.length} khung giờ):
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {previewSlots.slice(0, 12).map((slot) => (
                <span
                  key={slot}
                  className="rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 font-mono text-xs text-[var(--color-text)]"
                >
                  {slot}
                </span>
              ))}
              {previewSlots.length > 12 && (
                <span className="px-1.5 py-1 text-xs text-[var(--color-text-muted)]">
                  +{previewSlots.length - 12} khung giờ nữa…
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
