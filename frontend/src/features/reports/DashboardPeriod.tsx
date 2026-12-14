import { CalendarDays, CalendarRange, ArrowRight } from "lucide-react";
import { endOfMonth, format, isValid, parseISO } from "date-fns";
import { clinicDate } from "@/lib/format";
import type { DashboardRange, DashboardUnit } from "@/types/report";

const units = { day: "Ngày", month: "Tháng", year: "Năm" } as const;

export function currentRange(unit: DashboardUnit): DashboardRange {
  const today = clinicDate();
  const year = Number(today.slice(0, 4));
  if (unit === "year") return { unit, from: String(year - 4), to: String(year) };
  if (unit === "month") return { unit, from: year + "-01", to: year + "-12" };
  return { unit, from: today.slice(0, 8) + "01", to: format(endOfMonth(parseISO(today)), "yyyy-MM-dd") };
}

export function expandRange({ unit, from, to }: DashboardRange): DashboardRange | null {
  const length = unit === "year" ? 4 : unit === "month" ? 7 : 10;
  if (from.length !== length || to.length !== length || from > to || from.slice(0, 4) < "1900" ||
      to.slice(0, 4) > "9998" || !isValid(parseISO(from)) || !isValid(parseISO(to))) return null;
  if (unit === "year") return { unit, from: from + "-01-01", to: to + "-12-31" };
  if (unit === "month") return { unit, from: from + "-01", to: format(endOfMonth(parseISO(to + "-01")), "yyyy-MM-dd") };
  return { unit, from, to };
}

export function DashboardPeriod({ value, onChange }: {
  value: DashboardRange;
  onChange: (range: DashboardRange) => void;
}) {
  const year = Number(clinicDate().slice(0, 4));
  const fieldClass = "h-10 min-w-0 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm font-medium text-slate-800 focus:outline-2 focus:outline-teal-600 sm:w-40";
  const picker = (key: "from" | "to") => {
    const label = (key === "from" ? "Từ " : "Đến ") + units[value.unit].toLowerCase();
    const props = {
      className: fieldClass, "aria-label": label, value: value[key],
      onChange: (event: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) =>
        onChange({ ...value, [key]: event.target.value }),
    };
    if (value.unit === "year") return (
      <select {...props}>
        {Array.from({ length: year - 1900 + 6 }, (_, i) => year + 5 - i).map(y => <option key={y}>{y}</option>)}
      </select>
    );
    return (
      <div className="relative min-w-0 w-full sm:w-40">
        <input {...props} lang="vi" type={value.unit === "month" ? "month" : "date"}
          className={fieldClass + " peer cursor-pointer opacity-0 focus-visible:opacity-100"}
          onClick={e => e.currentTarget.showPicker?.()}
          min={value.unit === "day" ? "1900-01-01" : "1900-01"}
          max={value.unit === "day" ? "9998-12-31" : "9998-12"} />
        <span aria-hidden="true" className={fieldClass + " pointer-events-none absolute inset-0 flex items-center justify-between gap-1 peer-focus-visible:hidden"}>
          {value[key].split("-").reverse().join("/") || label}
          <CalendarDays className="size-4 shrink-0 text-slate-500" />
        </span>
      </div>
    );
  };

  return (
    <section aria-label="Bộ lọc thời gian" className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
        <CalendarRange className="size-5 text-teal-700" /> Bộ lọc thời gian
      </h2>
      <div className="grid w-full grid-cols-3 rounded-lg bg-slate-100 p-1 sm:w-auto">
        {(Object.keys(units) as DashboardUnit[]).map(unit => (
          <button key={unit} type="button" aria-pressed={unit === value.unit}
            onClick={() => { if (value.unit !== unit) onChange(currentRange(unit)); }}
            className={`cursor-pointer rounded-md px-4 py-1.5 text-sm font-semibold transition-colors ${unit === value.unit
              ? "bg-teal-700 text-white shadow-sm" : "text-slate-600 hover:bg-slate-200"}`}>
            {units[unit]}
          </button>
        ))}
      </div>
      <div className="flex min-w-0 w-full items-center gap-2 sm:w-auto">
        {picker("from")}<ArrowRight aria-hidden="true" className="size-4 shrink-0 text-slate-400" />{picker("to")}
      </div>
    </section>
  );
}
