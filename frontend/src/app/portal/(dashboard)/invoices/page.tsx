"use client";

import { useState } from "react";
import { Records, usePortalData } from "@/features/portal/PortalRecords";
import { Receipt } from "lucide-react";
import { dateTime, type Invoice } from "@/features/portal/portal-types";
import { StatusBadge } from "@/features/portal/portal-status";
import { EmptyState, ErrorState, ListSkeleton, Pagination } from "@/features/portal/PortalStates";

export default function PortalInvoicesPage() {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const result = usePortalData<{ items: Invoice[]; page: number; pageSize: number; totalCount: number }>(`invoices?page=${page}`, attempt);
  const data = result?.data;
  const pages = data ? Math.ceil(data.totalCount / data.pageSize) : 0;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-800">Cổng bệnh nhân</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Hóa đơn của tôi</h1>
      </header>
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-slate-900">
          <Receipt size={20} className="text-teal-700" aria-hidden="true" /> Danh sách hóa đơn
        </h2>
        {result?.error ? (
          <ErrorState message={result.error} onRetry={() => setAttempt((count) => count + 1)} />
        ) : !data ? <ListSkeleton />
          : data.items.length === 0 ? <EmptyState message="Bạn chưa có hóa đơn tại phòng khám này." />
            : (
              <ul className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                {data.items.map((invoice) => (
                  <li key={invoice.invoiceNumber} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="min-w-0 break-words font-semibold">{invoice.invoiceNumber}</p>
                      <StatusBadge kind="invoice" status={invoice.status} />
                    </div>
                    <time dateTime={invoice.issuedAt} className="mt-1 block text-slate-600">
                      {dateTime.format(new Date(invoice.issuedAt))}
                    </time>
                    <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-semibold">{invoice.totalAmount.toLocaleString("vi-VN")} đ</p>
                      <p className="text-xs text-slate-600">Còn nợ: {invoice.outstandingAmount.toLocaleString("vi-VN")} đ</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
        <Pagination page={page} pages={pages} onPage={setPage} label="hóa đơn" />
      </section>
    </div>
  );
}
