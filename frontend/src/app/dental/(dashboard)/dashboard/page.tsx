"use client";

import { redirect } from "next/navigation";
import { ClinicDashboard } from "@/features/reports/ClinicDashboard";
import { useAuth } from "@/hooks/useAuth";

export default function DashboardPage() {
  const { isLoading, hasPermission, user } = useAuth();
  if (isLoading) return <p role="status">Đang tải tổng quan…</p>;
  if (!hasPermission("reports.view")) {
    if (hasPermission("reception.read")) redirect("/dental/appointments?tab=reception");
    if (hasPermission("appointments.read")) redirect("/dental/appointments");
    return <p role="alert">Bạn chưa có quyền xem tổng quan.</p>;
  }
  if (!user?.activeClinicId) return <p>Chọn chi nhánh để xem tổng quan.</p>;
  return <ClinicDashboard key={user.activeClinicId} />;
}
