import type { PagedResponse } from "@/types/api";

export const stockPanel = "rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4";
export const field = "w-full rounded-[var(--radius)] border border-[var(--color-border-input)] bg-[var(--color-surface)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-teal-600";
export const button = "rounded-[var(--radius)] border border-[var(--color-border)] px-3 py-2 text-sm font-semibold hover:bg-[var(--color-bg)] focus-visible:outline-2 focus-visible:outline-teal-600 disabled:opacity-50";
export const primary = "rounded-[var(--radius)] bg-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-[var(--color-primary-contrast)] hover:opacity-90 focus-visible:outline-2 focus-visible:outline-teal-600 disabled:opacity-50";

export function StockPagination({ result, onPage }: { result: PagedResponse<unknown>; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(result.totalCount / result.pageSize));
  if (pages === 1 && result.page === 1) return null;
  return (
    <nav className="flex items-center justify-between gap-3" aria-label="Phân trang">
      <button type="button" className={button} disabled={result.page <= 1} onClick={() => onPage(result.page - 1)}>Trang trước</button>
      <span className="text-sm tabular-nums">{result.page} / {pages}</span>
      <button type="button" className={button} disabled={result.page >= pages} onClick={() => onPage(result.page + 1)}>Trang sau</button>
    </nav>
  );
}

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
