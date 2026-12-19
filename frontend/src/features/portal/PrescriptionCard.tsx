import { Pill } from "lucide-react";
import { dateTime, type Prescription } from "./portal-types";
import { StatusBadge } from "./portal-status";

export function PrescriptionCard({ order }: { order: Prescription }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold text-slate-900">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand" aria-hidden="true">
            <Pill size={16} />
          </span>
          Toa thuốc
        </p>
        <StatusBadge kind="prescription" status={order.status} />
      </div>
      {order.issuedAt && (
        <time dateTime={order.issuedAt} className="mt-1.5 block text-xs text-slate-600">
          {dateTime.format(new Date(order.issuedAt))}
        </time>
      )}
      <ul className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-white p-3">
        {order.medicines.map((item, index) => (
          <li key={`${item.name}/${index}`} className="border-b border-slate-100 pb-2.5 last:border-0 last:pb-0">
            <p className="font-medium text-slate-900">{item.name} · {item.quantity} {item.unit}</p>
            {item.dosage && <p className="mt-0.5 text-slate-700">{item.dosage}</p>}
            {item.instructions && <p className="mt-0.5 text-slate-600">{item.instructions}</p>}
          </li>
        ))}
      </ul>
    </article>
  );
}
