"use client";

import { useState } from "react";
import { Receipt } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { usePortalData } from "@/features/portal/PortalRecords";
import { dateTime, type Invoice } from "@/features/portal/portal-types";
import { StatusBadge } from "@/features/portal/portal-status";
import { EmptyState, ErrorState, ListSkeleton, Pagination } from "@/features/portal/PortalStates";
import { portalCardPadded, portalSecondaryButton, PortalPageHeader, PortalSectionHeading } from "@/components/portal/portal-ui";

function money(value: number) {
  return `${value.toLocaleString("vi-VN")} đ`;
}

export default function PortalInvoicesPage() {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const result = usePortalData<{ items: Invoice[]; page: number; pageSize: number; totalCount: number }>(`invoices?page=${page}`, attempt);
  const data = result?.data;
  const pages = data ? Math.ceil(data.totalCount / data.pageSize) : 0;

  return (
    <div className="space-y-6">
      <PortalPageHeader
        eyebrow="Cổng bệnh nhân"
        title="Hóa đơn của tôi"
        description="Theo dõi chi phí điều trị, xem chi tiết dịch vụ và các khoản còn lại cần thanh toán."
      />
      <section className={portalCardPadded}>
        <PortalSectionHeading icon={Receipt} title="Danh sách hóa đơn" />
        {result?.error ? (
          <ErrorState message={result.error} onRetry={() => setAttempt((count) => count + 1)} />
        ) : !data ? <ListSkeleton />
          : data.items.length === 0 ? <EmptyState message="Bạn chưa có hóa đơn tại phòng khám này." />
            : (
              <ul className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                {data.items.map((invoice) => (
                  <li key={invoice.invoiceNumber} className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="min-w-0 break-words font-semibold text-slate-900">Hóa đơn</p>
                      <StatusBadge kind="invoice" status={invoice.status} />
                    </div>
                    <time dateTime={invoice.issuedAt} className="mt-1.5 block text-xs text-slate-600">
                      {dateTime.format(new Date(invoice.issuedAt))}
                    </time>
                    <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-slate-200 pt-3">
                      <p className="font-semibold tabular-nums text-slate-900">{invoice.totalAmount.toLocaleString("vi-VN")} đ</p>
                      <p className="text-xs text-slate-600 tabular-nums">Còn nợ: {invoice.outstandingAmount.toLocaleString("vi-VN")} đ</p>
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button type="button" onClick={() => setSelected(invoice)}
                        className={`${portalSecondaryButton} min-h-10 px-3 text-xs`}>
                        Xem chi tiết
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
        <Pagination page={page} pages={pages} onPage={setPage} label="hóa đơn" />
      </section>

      {selected && (
        <Drawer isOpen width="wide" title="Chi tiết hóa đơn"
          description={`Ngày ${dateTime.format(new Date(selected.issuedAt))}`}
          onClose={() => setSelected(null)}
          footer={<button type="button" className={portalSecondaryButton} onClick={() => setSelected(null)}>Đóng</button>}>
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
              <p className="font-semibold text-slate-900">Trạng thái thanh toán</p>
              <StatusBadge kind="invoice" status={selected.status} />
            </div>

            <section aria-labelledby="invoice-services-title">
              <h3 id="invoice-services-title" className="text-base font-semibold text-slate-900">Dịch vụ / vật tư</h3>
              {selected.lines && selected.lines.length > 0 ? (
                <ul className="mt-3 space-y-2.5">
                  {selected.lines.map((line, index) => (
                    <li key={`${line.description}-${index}`} className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <p className="min-w-0 break-words font-semibold text-slate-900">{line.description}</p>
                        <p className="shrink-0 font-semibold tabular-nums text-slate-900">{money(line.amount)}</p>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        {line.quantity} × {money(line.unitPrice)}
                        {line.toothNumber ? ` · Răng ${line.toothNumber}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-slate-600">
                  Hóa đơn chưa có dòng dịch vụ chi tiết.
                </p>
              )}
            </section>

            <section aria-labelledby="invoice-total-title" className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <h3 id="invoice-total-title" className="text-base font-semibold text-slate-900">Tổng hợp thanh toán</h3>
              <dl className="mt-3 space-y-2 text-slate-700">
                <div className="flex items-center justify-between gap-3">
                  <dt>Tạm tính</dt>
                  <dd className="tabular-nums">{money(selected.subTotal ?? selected.lines?.reduce((sum, line) => sum + line.amount, 0) ?? selected.totalAmount)}</dd>
                </div>
                {selected.discountAmount !== undefined && selected.discountAmount > 0 && (
                  <div className="flex items-center justify-between gap-3 text-emerald-800">
                    <dt>Giảm giá</dt>
                    <dd className="tabular-nums">-{money(selected.discountAmount)}</dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-2 font-semibold text-slate-900">
                  <dt>Tổng cộng</dt>
                  <dd className="tabular-nums">{money(selected.totalAmount)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 text-amber-900">
                  <dt>Còn nợ</dt>
                  <dd className="font-semibold tabular-nums">{money(selected.outstandingAmount)}</dd>
                </div>
              </dl>
              {selected.notes && <p className="mt-3 border-t border-slate-200 pt-3 leading-relaxed text-slate-700">Ghi chú: {selected.notes}</p>}
            </section>
          </div>
        </Drawer>
      )}
    </div>
  );
}
