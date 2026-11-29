import type { PagedResponse } from "@/types/api";

export const adminPanel = "rounded-xl border border-slate-700 bg-slate-900 p-5";
export const adminField = "block w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-300";
export const adminButton = "inline-flex items-center rounded-lg border border-slate-600 px-3 py-2 text-sm font-semibold text-slate-100 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-indigo-300 disabled:opacity-50";
export const adminPrimary = "inline-flex items-center rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-indigo-300 disabled:opacity-50";

export function readAdminConfirmation(form: HTMLFormElement, values: FormData) {
  const input = form.elements.namedItem("adminPassword");
  if (input instanceof HTMLInputElement) input.value = "";
  return { reason: String(values.get("reason") ?? "").trim(), password: String(values.get("adminPassword") ?? "") };
}

export function AdminConfirmationFields() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm font-medium">
        <span>Lý do thay đổi</span>
        <textarea className={adminField} name="reason" required maxLength={500} rows={2} />
      </label>
      <AdminPasswordField />
    </div>
  );
}

export function AdminPasswordField() {
  return (
    <label className="space-y-1 text-sm font-medium">
      <span>Mật khẩu quản trị</span>
      <input className={adminField} type="password" name="adminPassword" required maxLength={512} autoComplete="current-password" />
    </label>
  );
}

export function AdminPagination({ result, onPage }: {
  result: Pick<PagedResponse<unknown>, "page" | "pageSize" | "totalCount">;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(result.totalCount / result.pageSize));
  if (pages === 1 && result.page === 1) return null;

  return (
    <nav aria-label="Phân trang" className="flex items-center justify-between gap-3">
      <button type="button" className={adminButton} disabled={result.page <= 1} onClick={() => onPage(result.page - 1)}>Trang trước</button>
      <span className="text-sm tabular-nums">{result.page} / {pages}</span>
      <button type="button" className={adminButton} disabled={result.page >= pages} onClick={() => onPage(result.page + 1)}>Trang sau</button>
    </nav>
  );
}
