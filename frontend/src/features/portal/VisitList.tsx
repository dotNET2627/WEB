import { CalendarDays, MapPin } from "lucide-react";
import { dateTime, type Visit } from "./portal-types";
import { StatusBadge } from "./portal-status";

export function VisitList({ visits }: { visits: Visit[] }) {
  return (
    <ul className="mt-4 space-y-3 text-sm">
      {visits.map((visit) => (
        <li key={visit.id} className="rounded-xl border border-slate-200 bg-slate-50/40 p-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="flex items-center gap-2 font-semibold text-slate-900">
                <CalendarDays size={15} className="shrink-0 text-brand" aria-hidden="true" />
                <time dateTime={visit.startsAt}>{dateTime.format(new Date(visit.startsAt))}</time>
              </p>
              {visit.clinicName && (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <MapPin size={13} className="shrink-0 text-brand" aria-hidden="true" />
                  {visit.clinicName}
                </p>
              )}
              {visit.doctorName && <p className="mt-1.5 text-slate-700">{visit.doctorName}</p>}
              {visit.reason && <p className="mt-1 break-words leading-relaxed text-slate-600">{visit.reason}</p>}
            </div>
            <StatusBadge kind="visit" status={visit.status} />
          </div>
        </li>
      ))}
    </ul>
  );
}
