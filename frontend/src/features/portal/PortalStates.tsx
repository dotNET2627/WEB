export function ListSkeleton() {
  return (
    <div role="status" aria-label="Đang tải…" className="mt-4 space-y-3" aria-busy="true">
      <span className="sr-only">Đang tải…</span>
      <div className="h-4 w-2/3 animate-pulse rounded bg-slate-200" aria-hidden="true" />
      <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200" aria-hidden="true" />
      <div className="h-4 w-3/4 animate-pulse rounded bg-slate-200" aria-hidden="true" />
    </div>
  );
}

export function EmptyState({ message }: { message: string }) {
  return <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">{message}</p>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
      <p role="alert" className="text-rose-800">{message}</p>
      <button type="button" className="font-semibold text-teal-800 underline" onClick={onRetry}>Thử lại</button>
    </div>
  );
}

export function Pagination({ page, pages, onPage, label }: {
  page: number;
  pages: number;
  onPage: (p: number) => void;
  label: string;
}) {
  if (pages <= 1) return null;
  const control = "min-h-11 rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50 disabled:opacity-50";
  return (
    <nav className="mt-4 flex items-center justify-between gap-2" aria-label={`Phân trang ${label}`}>
      <button type="button" className={control} disabled={page <= 1} onClick={() => onPage(page - 1)}>Trang trước</button>
      <span className="text-sm text-slate-600">{page} / {pages}</span>
      <button type="button" className={control} disabled={page >= pages} onClick={() => onPage(page + 1)}>Trang sau</button>
    </nav>
  );
}
