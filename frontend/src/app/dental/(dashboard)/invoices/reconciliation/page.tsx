"use client";

import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { BankTransferReconciliationView } from "@/features/billing/BankTransferReconciliationView";

export default function BankTransferReconciliationPage() {
  const { user, isLoading, hasPermission } = useAuth();
  if (isLoading) return <p role="status" className="text-sm">Đang tải chi nhánh…</p>;
  const clinicId = user?.activeClinicId;
  if (!clinicId || !hasPermission("invoices.read") || !hasPermission("invoices.pay"))
    return <p role="alert" className="text-sm">Bạn cần quyền xem hóa đơn và ghi nhận thanh toán ở chi nhánh đã chọn.</p>;
  return (
    <div className="space-y-4">
      <Link href="/dental/invoices" className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--color-primary)] underline underline-offset-4">Về hóa đơn</Link>
      <BankTransferReconciliationView key={clinicId} />
    </div>
  );
}
