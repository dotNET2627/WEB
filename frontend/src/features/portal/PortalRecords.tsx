"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { PortalError, requestPortal } from "@/lib/portal-client";
import { dateTime, type Page } from "./portal-types";
import { EmptyState, ErrorState, ListSkeleton, Pagination } from "./PortalStates";
import { portalCardPadded } from "@/components/portal/portal-ui";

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

  return (
    <section className={portalCardPadded}>
      <h2 className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">{icon}</span>
        <span>{title}</span>
      </h2>
      {result?.error ? (
        <ErrorState message={result.error} onRetry={() => setAttempt((count) => count + 1)} />
      ) : !data ? <ListSkeleton />
        : data.items.length === 0 ? <EmptyState message={empty} />
          : render(data.items)}
      <Pagination page={page} pages={pages} onPage={setPage} label={title.toLowerCase()} />
    </section>
  );
}

export { dateTime };
