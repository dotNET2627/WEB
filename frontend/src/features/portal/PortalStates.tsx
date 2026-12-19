import type { ReactNode } from "react";
import { CircleAlert, Inbox, type LucideIcon } from "lucide-react";

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" className="mt-4 space-y-3" aria-busy="true">
      <span className="sr-only">Đang tải…</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3" aria-hidden="true">
          <div className="size-10 shrink-0 animate-pulse rounded-xl bg-slate-100" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-3.5 w-2/5 animate-pulse rounded bg-slate-200" />
            <div className="h-3 w-3/5 animate-pulse rounded bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  message,
  title,
  icon: Icon = Inbox,
  action,
}: {
  message: string;
  title?: string;
  icon?: LucideIcon;
  action?: ReactNode;
}) {
  return (
    <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
      <span className="grid size-11 place-items-center rounded-xl bg-white text-slate-500 ring-1 ring-slate-200">
        <Icon size={20} aria-hidden="true" />
      </span>
      {title && <p className="mt-3 text-sm font-semibold text-slate-900">{title}</p>}
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-slate-600">{message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm">
      <CircleAlert size={17} className="shrink-0 text-rose-700" aria-hidden="true" />
      <p role="alert" className="min-w-0 flex-1 text-rose-800">{message}</p>
      <button type="button" className="shrink-0 font-semibold text-rose-800 underline underline-offset-2" onClick={onRetry}>Thử lại</button>
    </div>
  );
}

export function LockedState() {
  return (
    <section className="mx-auto max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-sm sm:p-8">
      <p className="text-sm font-semibold text-brand">Cổng bệnh nhân</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Tài khoản đã bị khóa</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-700">
        Tài khoản bệnh nhân đã bị khóa. Vui lòng liên hệ phòng khám để mở khóa.
      </p>
    </section>
  );
}

export function Pagination({ page, pages, onPage, label }: {
  page: number;
  pages: number;
  onPage: (p: number) => void;
  label: string;
}) {
  if (pages <= 1) return null;
  const control = "min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium hover:bg-slate-50 disabled:opacity-50";
  return (
    <nav className="mt-5 flex items-center justify-between gap-2" aria-label={`Phân trang ${label}`}>
      <button type="button" className={control} disabled={page <= 1} onClick={() => onPage(page - 1)}>Trang trước</button>
      <span className="text-sm tabular-nums text-slate-600">{page} / {pages}</span>
      <button type="button" className={control} disabled={page >= pages} onClick={() => onPage(page + 1)}>Trang sau</button>
    </nav>
  );
}
