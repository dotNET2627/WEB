"use client";

import { useMemo, useState } from "react";
import { Info, Layers, Printer, RotateCcw } from "lucide-react";
import type { PortalTooth } from "./portal-types";
import { toothConditionLabel, toothSurfaceLabel } from "./portal-status";

const TOOTH_NAMES: Record<number, string> = {
  18: "Răng khôn trên phải", 17: "Răng cối lớn 2 trên phải", 16: "Răng cối lớn 1 trên phải",
  15: "Răng cối nhỏ 2 trên phải", 14: "Răng cối nhỏ 1 trên phải", 13: "Răng nanh trên phải",
  12: "Răng cửa bên trên phải", 11: "Răng cửa giữa trên phải",
  21: "Răng cửa giữa trên trái", 22: "Răng cửa bên trên trái", 23: "Răng nanh trên trái",
  24: "Răng cối nhỏ 1 trên trái", 25: "Răng cối nhỏ 2 trên trái", 26: "Răng cối lớn 1 trên trái",
  27: "Răng cối lớn 2 trên trái", 28: "Răng khôn trên trái",
  48: "Răng khôn dưới phải", 47: "Răng cối lớn 2 dưới phải", 46: "Răng cối lớn 1 dưới phải",
  45: "Răng cối nhỏ 2 dưới phải", 44: "Răng cối nhỏ 1 dưới phải", 43: "Răng nanh dưới phải",
  42: "Răng cửa bên dưới phải", 41: "Răng cửa giữa dưới phải",
  31: "Răng cửa giữa dưới trái", 32: "Răng cửa bên dưới trái", 33: "Răng nanh dưới trái",
  34: "Răng cối nhỏ 1 dưới trái", 35: "Răng cối nhỏ 2 dưới trái", 36: "Răng cối lớn 1 dưới trái",
  37: "Răng cối lớn 2 dưới trái", 38: "Răng khôn dưới trái",
  55: "Răng cối sữa 2 trên phải", 54: "Răng cối sữa 1 trên phải", 53: "Răng nanh sữa trên phải",
  52: "Răng cửa bên sữa trên phải", 51: "Răng cửa giữa sữa trên phải",
  61: "Răng cửa giữa sữa trên trái", 62: "Răng cửa bên sữa trên trái", 63: "Răng nanh sữa trên trái",
  64: "Răng cối sữa 1 trên trái", 65: "Răng cối sữa 2 trên trái",
  85: "Răng cối sữa 2 dưới phải", 84: "Răng cối sữa 1 dưới phải", 83: "Răng nanh sữa dưới phải",
  82: "Răng cửa bên sữa dưới phải", 81: "Răng cửa giữa sữa dưới phải",
  71: "Răng cửa giữa sữa dưới trái", 72: "Răng cửa bên sữa dưới trái", 73: "Răng nanh sữa dưới trái",
  74: "Răng cối sữa 1 dưới trái", 75: "Răng cối sữa 2 dưới trái",
};

const ADULT_UPPER_RIGHT = [18, 17, 16, 15, 14, 13, 12, 11];
const ADULT_UPPER_LEFT = [21, 22, 23, 24, 25, 26, 27, 28];
const ADULT_LOWER_RIGHT = [48, 47, 46, 45, 44, 43, 42, 41];
const ADULT_LOWER_LEFT = [31, 32, 33, 34, 35, 36, 37, 38];
const PRIMARY_UPPER_RIGHT = [55, 54, 53, 52, 51];
const PRIMARY_UPPER_LEFT = [61, 62, 63, 64, 65];
const PRIMARY_LOWER_RIGHT = [85, 84, 83, 82, 81];
const PRIMARY_LOWER_LEFT = [71, 72, 73, 74, 75];

type NormalizedCondition = "healthy" | "caries" | "filled" | "crown" | "bridge" | "root_canal" | "extracted" | "implant" | "unknown";

function normalizeCondition(raw: string): NormalizedCondition {
  const key = raw.trim().toLowerCase().replace(/[\s_-]/g, "");
  if (key === "healthy") return "healthy";
  if (key === "caries") return "caries";
  if (key === "filled") return "filled";
  if (key === "crown") return "crown";
  if (key === "bridge") return "bridge";
  if (key === "rootcanon" || key === "rootcanal") return "root_canal";
  if (key === "extracted") return "extracted";
  if (key === "implant") return "implant";
  return "unknown";
}

function getSurfaceColor(condition: NormalizedCondition, hasSurface: boolean, surface: string): string {
  if (condition === "healthy" || condition === "extracted" || condition === "unknown") {
    return condition === "extracted" ? "#F1F5F9" : "#FFFFFF";
  }
  if (condition === "caries") return hasSurface ? "#EF4444" : "#FEE2E2";
  if (condition === "filled") return hasSurface ? "#2563EB" : "#DBEAFE";
  if (condition === "crown") return "#FDE68A";
  if (condition === "bridge") return hasSurface ? "#06B6D4" : "#CFFAFE";
  if (condition === "root_canal") return surface === "O" ? "#C084FC" : "#F3E8FF";
  if (condition === "implant") return "#99F6E4";
  return "#FFFFFF";
}

function ToothSvg({ number, tooth, isUpper, selected, onSelect }: {
  number: number;
  tooth: PortalTooth | undefined;
  isUpper: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const condition = conditionOf(tooth);
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`Răng số ${number}: ${TOOTH_NAMES[number] ?? `Răng số ${number}`}, Tình trạng: ${toothConditionLabel(tooth?.condition ?? "Healthy")}`}
      className={`group relative flex min-h-[52px] min-w-[40px] flex-col items-center justify-center rounded-lg p-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${selected ? "bg-brand-soft ring-2 ring-brand/30" : "hover:bg-brand-soft/50"}`}
    >
      {isUpper && (
        <span className="mb-0.5 text-[11px] font-bold tabular-nums text-slate-800 group-hover:text-brand">{number}</span>
      )}
      <span className="relative block size-8 overflow-hidden rounded-md border border-slate-300 bg-white shadow-xs">
        <svg viewBox="0 0 100 100" className="size-full" aria-hidden="true">
          <polygon points="0,0 100,0 75,25 25,25" fill={getSurfaceColor(condition, hasSurface(tooth, "B"), "B")} stroke="#94A3B8" strokeWidth="2" />
          <polygon points="25,75 75,75 100,100 0,100" fill={getSurfaceColor(condition, hasSurface(tooth, "L"), "L")} stroke="#94A3B8" strokeWidth="2" />
          <polygon points="0,0 25,25 25,75 0,100" fill={getSurfaceColor(condition, hasSurface(tooth, "M"), "M")} stroke="#94A3B8" strokeWidth="2" />
          <polygon points="75,25 100,0 100,100 75,75" fill={getSurfaceColor(condition, hasSurface(tooth, "D"), "D")} stroke="#94A3B8" strokeWidth="2" />
          <polygon points="25,25 75,25 75,75 25,75" fill={getSurfaceColor(condition, hasSurface(tooth, "O"), "O")} stroke="#94A3B8" strokeWidth="2" />
          {condition === "extracted" && (
            <>
              <line x1="5" y1="5" x2="95" y2="95" stroke="#475569" strokeWidth="10" strokeLinecap="round" />
              <line x1="95" y1="5" x2="5" y2="95" stroke="#475569" strokeWidth="10" strokeLinecap="round" />
            </>
          )}
          {condition === "crown" && <rect x="5" y="5" width="90" height="90" fill="none" stroke="#D97706" strokeWidth="8" rx="8" />}
          {condition === "bridge" && <rect x="5" y="5" width="90" height="90" fill="none" stroke="#0891B2" strokeWidth="8" rx="8" />}
          {condition === "implant" && <circle cx="50" cy="50" r="16" fill="#0D9488" stroke="#0F766E" strokeWidth="3" />}
        </svg>
      </span>
      {!isUpper && (
        <span className="mt-0.5 text-[11px] font-bold tabular-nums text-slate-800 group-hover:text-brand">{number}</span>
      )}
      {condition !== "healthy" && (
        <span className={`absolute right-0 top-0 size-2 rounded-full ring-1 ring-white ${conditionDot(condition)}`} aria-hidden="true" />
      )}
    </button>
  );
}

function conditionOf(tooth: PortalTooth | undefined): NormalizedCondition {
  return normalizeCondition(tooth?.condition ?? "Healthy");
}

function hasSurface(tooth: PortalTooth | undefined, surface: string) {
  return Boolean(tooth?.surfaces?.some((item) => item.toUpperCase() === surface));
}

function conditionDot(condition: NormalizedCondition) {
  if (condition === "caries") return "bg-red-500";
  if (condition === "filled") return "bg-blue-500";
  if (condition === "crown") return "bg-amber-500";
  if (condition === "bridge") return "bg-cyan-500";
  if (condition === "extracted") return "bg-slate-600";
  if (condition === "root_canal") return "bg-purple-500";
  if (condition === "implant") return "bg-teal-600";
  return "bg-slate-400";
}

export function PortalOdontogram({ teeth, onRetry }: { teeth: PortalTooth[]; onRetry?: () => void }) {
  const hasPrimaryOnly = teeth.length > 0 && teeth.every((tooth) => tooth.toothNumber >= 51);
  const [isPediatric, setIsPediatric] = useState(hasPrimaryOnly);
  const [selectedTooth, setSelectedTooth] = useState<number | null>(null);
  const byNumber = useMemo(() => new Map(teeth.map((tooth) => [tooth.toothNumber, tooth])), [teeth]);

  const stats = useMemo(() => {
    const counts = { caries: 0, filled: 0, extracted: 0, crown: 0, bridge: 0, rootCanal: 0, implant: 0, totalAffected: 0 };
    for (const tooth of teeth) {
      const condition = conditionOf(tooth);
      if (condition === "healthy" || condition === "unknown") continue;
      counts.totalAffected++;
      if (condition === "caries") counts.caries++;
      else if (condition === "filled") counts.filled++;
      else if (condition === "extracted") counts.extracted++;
      else if (condition === "crown") counts.crown++;
      else if (condition === "bridge") counts.bridge++;
      else if (condition === "root_canal") counts.rootCanal++;
      else if (condition === "implant") counts.implant++;
    }
    return counts;
  }, [teeth]);

  const upperRight = isPediatric ? PRIMARY_UPPER_RIGHT : ADULT_UPPER_RIGHT;
  const upperLeft = isPediatric ? PRIMARY_UPPER_LEFT : ADULT_UPPER_LEFT;
  const lowerRight = isPediatric ? PRIMARY_LOWER_RIGHT : ADULT_LOWER_RIGHT;
  const lowerLeft = isPediatric ? PRIMARY_LOWER_LEFT : ADULT_LOWER_LEFT;
  const selected = selectedTooth !== null ? byNumber.get(selectedTooth) : undefined;
  const selectedCondition = selected ? conditionOf(selected) : "healthy";
  const selectedSurfaces = selected?.surfaces?.map(toothSurfaceLabel).filter(Boolean) ?? [];

  const renderTooth = (number: number, isUpper: boolean) => (
    <ToothSvg key={number} number={number} tooth={byNumber.get(number)} isUpper={isUpper}
      selected={selectedTooth === number} onSelect={() => setSelectedTooth(number)} />
  );

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Layers size={20} className="shrink-0 text-brand" aria-hidden="true" />
            <h3 className="text-lg font-semibold text-slate-900 sm:text-xl">Sơ đồ răng giải phẫu 5 mặt (FDI Dental Chart)</h3>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Sơ đồ do bác sĩ cập nhật trong hồ sơ khám. Chạm vào từng răng để xem chẩn đoán và ghi chú.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium" role="group" aria-label="Chế độ răng">
            <button type="button" aria-pressed={!isPediatric} onClick={() => { setIsPediatric(false); setSelectedTooth(null); }}
              className={`min-h-9 rounded-lg px-3 transition ${!isPediatric ? "bg-white font-semibold text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"}`}>
              Răng vĩnh viễn (32 răng)
            </button>
            <button type="button" aria-pressed={isPediatric} onClick={() => { setIsPediatric(true); setSelectedTooth(null); }}
              className={`min-h-9 rounded-lg px-3 transition ${isPediatric ? "bg-white font-semibold text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"}`}>
              Răng sữa trẻ em (20 răng)
            </button>
          </div>
          {onRetry && (
            <button type="button" onClick={onRetry} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50">
              <RotateCcw size={14} aria-hidden="true" /> Tải lại
            </button>
          )}
          <button type="button" onClick={() => window.print()} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50">
            <Printer size={14} aria-hidden="true" /> In nha bạ
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          ["Răng can thiệp", stats.totalAffected, "border-slate-200 bg-white text-slate-900"],
          ["Sâu răng (Caries)", stats.caries, "border-red-200 bg-red-50 text-red-800"],
          ["Đã trám (Filled)", stats.filled, "border-blue-200 bg-blue-50 text-blue-800"],
          ["Bọc sứ (Crown)", stats.crown, "border-amber-200 bg-amber-50 text-amber-800"],
          ["Cầu răng (Bridge)", stats.bridge, "border-cyan-200 bg-cyan-50 text-cyan-900"],
          ["Điều trị tủy (Endo)", stats.rootCanal, "border-purple-200 bg-purple-50 text-purple-800"],
          ["Đã nhổ (Extracted)", stats.extracted, "border-slate-300 bg-slate-100 text-slate-800"],
          ["Implant", stats.implant, "border-teal-200 bg-teal-50 text-teal-800"],
        ].map(([label, value, tone]) => (
          <div key={String(label)} className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${tone}`}>
            <span className="text-[11px] font-medium">{label}</span>
            <span className="text-sm font-bold tabular-nums">{value}</span>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="mx-auto min-w-[760px] space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <span>PHẢI (Cung 1{isPediatric ? " / 5" : ""})</span>
              <span className="font-bold text-brand">HÀM TRÊN (Maxillary Arch)</span>
              <span>TRÁI (Cung 2{isPediatric ? " / 6" : ""})</span>
            </div>
            <div className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50/80 p-2">
              <div className="flex items-center gap-0.5">{upperRight.map((number) => renderTooth(number, true))}</div>
              <div className="mx-1 flex h-12 w-0.5 flex-col items-center justify-between bg-red-400" title="Đường giữa mặt" aria-hidden="true">
                <span className="size-1.5 rounded-full bg-red-500" />
                <span className="size-1.5 rounded-full bg-red-500" />
              </div>
              <div className="flex items-center gap-0.5">{upperLeft.map((number) => renderTooth(number, true))}</div>
            </div>
          </div>

          <div className="relative flex items-center justify-center">
            <div className="w-full border-t border-dashed border-slate-300" />
            <span className="absolute rounded-full border border-slate-200 bg-white px-3 py-0.5 text-[10px] font-semibold uppercase text-slate-500">Mặt phẳng cắn (Occlusal Plane)</span>
          </div>

          <div>
            <div className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50/80 p-2">
              <div className="flex items-center gap-0.5">{lowerRight.map((number) => renderTooth(number, false))}</div>
              <div className="mx-1 flex h-12 w-0.5 flex-col items-center justify-between bg-red-400" title="Đường giữa mặt" aria-hidden="true">
                <span className="size-1.5 rounded-full bg-red-500" />
                <span className="size-1.5 rounded-full bg-red-500" />
              </div>
              <div className="flex items-center gap-0.5">{lowerLeft.map((number) => renderTooth(number, false))}</div>
            </div>
            <div className="mt-1.5 flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
              <span>PHẢI (Cung 4{isPediatric ? " / 8" : ""})</span>
              <span className="font-bold text-brand">HÀM DƯỚI (Mandibular Arch)</span>
              <span>TRÁI (Cung 3{isPediatric ? " / 7" : ""})</span>
            </div>
          </div>
        </div>
      </div>
      <p className="text-xs text-slate-600 md:hidden">Vuốt ngang sơ đồ để xem toàn bộ cung răng.</p>

      {selectedTooth !== null && (
        <div className="rounded-xl border border-brand/20 bg-brand-soft/40 p-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-semibold text-slate-900">Răng {selectedTooth} · {TOOTH_NAMES[selectedTooth] ?? `Răng số ${selectedTooth}`}</p>
              <p className="mt-1 text-slate-700">Tình trạng: {toothConditionLabel(selected?.condition ?? "Healthy")}</p>
              {selectedSurfaces.length > 0 && <p className="mt-1 text-slate-700">Mặt răng: {selectedSurfaces.join(", ")}</p>}
              {selected?.note && <p className="mt-1 leading-relaxed text-slate-700">Ghi chú: {selected.note}</p>}
              {!selected && <p className="mt-1 text-slate-600">Răng chưa có ghi nhận điều trị.</p>}
            </div>
            <button type="button" onClick={() => setSelectedTooth(null)} className="text-xs font-semibold text-brand underline underline-offset-2">Đóng</button>
          </div>
        </div>
      )}

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2">
          <Info size={16} className="text-slate-600" aria-hidden="true" />
          <h4 className="text-sm font-semibold text-slate-900">Chú giải ký hiệu &amp; quy chuẩn 5 mặt giải phẫu</h4>
        </div>
        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-4">
          <div className="flex items-center gap-2"><span className="size-4 rounded border border-slate-300 bg-white" aria-hidden="true" /> Khỏe mạnh (Healthy)</div>
          <div className="flex items-center gap-2"><span className="size-4 rounded border border-red-500 bg-red-500" aria-hidden="true" /> Sâu răng (Màu đỏ)</div>
          <div className="flex items-center gap-2"><span className="size-4 rounded border border-blue-600 bg-blue-600" aria-hidden="true" /> Đã trám (Màu xanh)</div>
          <div className="flex items-center gap-2"><span className="size-4 rounded border-2 border-amber-500 bg-amber-100" aria-hidden="true" /> Bọc răng sứ (Viền vàng)</div>
          <div className="flex items-center gap-2"><span className="size-4 rounded border-2 border-cyan-600 bg-cyan-100" aria-hidden="true" /> Cầu răng (Viền xanh)</div>
          <div className="flex items-center gap-2"><span className="flex size-4 items-center justify-center rounded bg-slate-300 text-[10px] font-bold text-slate-700" aria-hidden="true">✕</span> Đã nhổ (Gạch chéo)</div>
          <div className="flex items-center gap-2"><span className="flex size-4 items-center justify-center rounded-full bg-brand text-[10px] text-white" aria-hidden="true">●</span> Implant (Trụ titan)</div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-2 text-xs text-slate-600">
          <span><strong>M</strong>: Mặt gần (Mesial)</span>
          <span><strong>D</strong>: Mặt xa (Distal)</span>
          <span><strong>O</strong>: Mặt nhai / Bờ cắn (Occlusal)</span>
          <span><strong>B</strong>: Mặt ngoài (Buccal)</span>
          <span><strong>L</strong>: Mặt trong (Lingual/Palatal)</span>
        </div>
      </div>
      {selectedCondition === "unknown" && selected && (
        <p role="status" className="text-xs text-amber-800">Tình trạng răng đang được cập nhật.</p>
      )}
    </div>
  );
}
