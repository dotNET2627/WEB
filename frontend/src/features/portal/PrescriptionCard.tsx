import { dateTime, type Prescription } from "./portal-types";
import { StatusBadge } from "./portal-status";

export function PrescriptionCard({ order }: { order: Prescription }) {
  return (
    <article className="rounded-xl border border-slate-200 p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-semibold">{order.code}</p>
        <StatusBadge kind="prescription" status={order.status} />
      </div>
      {order.issuedAt && (
        <time dateTime={order.issuedAt} className="mt-1 block text-slate-600">
          {dateTime.format(new Date(order.issuedAt))}
        </time>
      )}
      <ul className="mt-3 space-y-2 rounded-xl bg-slate-50 p-3">
        {order.medicines.map((item, index) => (
          <li key={`${item.name}/${index}`}>
            <p className="font-medium">{item.name} · {item.quantity} {item.unit}</p>
            {item.dosage && <p className="text-slate-700">{item.dosage}</p>}
            {item.instructions && <p className="text-slate-700">{item.instructions}</p>}
          </li>
        ))}
      </ul>
    </article>
  );
}
