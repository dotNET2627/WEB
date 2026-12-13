"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { PortalError, requestPortal } from "@/lib/portal-client";
import { dateTime, type Page } from "./portal-types";

export function usePortalData<T>(resource: string, version = 0) {
  const key = `${resource}/${version}`;
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    void requestPortal<T>(resource, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setState({ key, data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof PortalError && error.status === 401) {
          window.location.replace("/portal/login");
          return;
        }
        setState({
          key,
          error: error instanceof PortalError ? error.message : "Không thể tải dữ liệu. Hãy thử lại."
        });
      });
    return () => controller.abort();
  }, [key, resource]);
  return state?.key === key ? state : undefined;
}

export function Records<T>({ title, icon, resource, empty, render }: {
  title: string;
  icon: ReactNode;
  resource: string;
  empty: string;
  render: (items: T[]) => ReactNode;
}) {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const result = usePortalData<Page<T>>(`${resource}?page=${page}`, attempt);
  const data = result?.data;
  const pages = data ? Math.ceil(data.totalCount / data.pageSize) : 0;
  const control = "min-h-11 rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50 disabled:opacity-50";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-slate-900">{icon}{title}</h2>
      {result?.error ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <p role="alert" className="text-rose-800">{result.error}</p>
          <button type="button" className="font-semibold text-teal-800 underline" onClick={() => setAttempt((count) => count + 1)}>Thử lại</button>
        </div>
      ) : !data ? <p role="status" className="mt-4 text-sm text-slate-600">Đang tải…</p>
        : data.items.length === 0 ? <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">{empty}</p>
          : render(data.items)}
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between gap-2" aria-label={`Phân trang ${title.toLowerCase()}`}>
          <button className={control} disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</button>
          <span className="text-sm text-slate-600">{page} / {pages}</span>
          <button className={control} disabled={page >= pages} onClick={() => setPage(page + 1)}>Trang sau</button>
        </nav>
      )}
    </section>
  );
}

export { dateTime };
