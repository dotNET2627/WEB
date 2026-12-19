"use client";

import { useAuth } from "@/hooks/useAuth";
import { ExpenseManagementView } from "@/features/expenses/ExpenseManagementView";

export default function ExpensesPage() {
  const { user } = useAuth();
  const clinicId = user?.activeClinicId;

  if (!clinicId) {
    return <p className="text-sm text-slate-600">Chọn phòng khám để quản lý phiếu chi.</p>;
  }

  return <ExpenseManagementView key={clinicId} clinicId={clinicId} />;
}
