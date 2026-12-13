"use client";

import { useState } from "react";
import { Records, usePortalData } from "@/features/portal/PortalRecords";
import { Receipt } from "lucide-react";
import type { Invoice } from "@/features/portal/portal-types";

export default function PortalInvoicesPage() {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const result = usePortalData<{ items: Invoice[]; page: number; pageSize: number; totalCount: number }>(`invoices?page=${page}`, attempt);
  const data = result?.data;
  const pages = data ? Math.ceil(data.totalCount / data.pageSize) : 0;
  const control = "min-h-11 rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50 disabled:opacity-50";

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
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
            <p role="alert" className="text-rose-800">{result.error}</p>
            <button type="button" className="font-semibold text-teal-800 underline" onClick={() => setAttempt((count) => count + 1)}>Thử lại</button>
          </div>
        ) : !data ? <p role="status" className="mt-4 text-sm text-slate-600">Đang tải…</p>
          : data.items.length === 0 ? <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">Bạn chưa có hóa đơn tại phòng khám này.</p>
            : (
              <ul className="mt-4 divide-y divide-slate-200 text-sm">
                {data.items.map((invoice) => (
                  <li key={invoice.invoiceNumber} className="flex flex-wrap justify-between gap-2 py-3">
                    <div className="min-w-0 break-words">
                      <p className="font-semibold">{invoice.invoiceNumber}</p>
                      <p className="mt-1 text-slate-600">{new Date(invoice.issuedAt).toLocaleString("vi-VN")}</p>
                      <p className="mt-1 text-xs text-slate-500">{invoice.status}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold">{invoice.totalAmount.toLocaleString("vi-VN")} đ</p>
                      <p className="mt-1 text-xs text-slate-600">Còn nợ: {invoice.outstandingAmount.toLocaleString("vi-VN")} đ</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
        {pages > 1 && (
          <nav className="mt-4 flex items-center justify-between gap-2" aria-label="Phân trang hóa đơn">
            <button className={control} disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</button>
            <span className="text-sm text-slate-600">{page} / {pages}</span>
            <button className={control} disabled={page >= pages} onClick={() => setPage(page + 1)}>Trang sau</button>
          </nav>
        )}
      </section>
    </div>
  );
}
