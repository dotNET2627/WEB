"use client";

import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { InvoiceListView } from "@/features/billing/InvoiceListView";

export default function InvoicesPage() {
  const { user, hasPermission } = useAuth();
  const clinicId = user?.activeClinicId;

  if (!clinicId) {
    return <p className="text-sm text-slate-600">Chọn phòng khám để xem hóa đơn.</p>;
  }

  return (
    <div className="space-y-3">
      {hasPermission("invoices.read") && hasPermission("invoices.pay") && (
        <Link href="/dental/invoices/reconciliation" className="inline-flex min-h-11 items-center rounded-lg border border-[var(--color-border)] bg-white px-4 text-sm font-semibold text-teal-900 hover:bg-teal-50">
          Đối soát VietQR
        </Link>
      )}
      <InvoiceListView key={clinicId} clinicId={clinicId} />
    </div>
  );
}
