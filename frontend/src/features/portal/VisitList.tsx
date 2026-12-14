import { dateTime, type Visit } from "./portal-types";
import { StatusBadge } from "./portal-status";

export function VisitList({ visits }: { visits: Visit[] }) {
  return (
    <ul className="mt-4 divide-y divide-slate-200 text-sm">
      {visits.map((visit) => (
        <li key={visit.id} className="flex flex-wrap justify-between gap-2 py-3">
          <div className="min-w-0 break-words">
            <time dateTime={visit.startsAt} className="font-semibold">{dateTime.format(new Date(visit.startsAt))}</time>
            {visit.doctorName && <p className="mt-1 text-slate-700">{visit.doctorName}</p>}
            {visit.reason && <p className="mt-1 text-slate-600">{visit.reason}</p>}
          </div>
          <StatusBadge kind="visit" status={visit.status} />
        </li>
      ))}
    </ul>
  );
}
