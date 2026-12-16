"use client";

import { useAuth } from "@/hooks/useAuth";
import { DoctorRevenueView } from "@/features/reports/DoctorRevenueView";

export default function DoctorRevenuePage() {
  const { user, hasPermission, isLoading } = useAuth();
  const clinicId = user?.activeClinicId;

  if (isLoading) {
    return <p role="status" className="text-sm text-slate-600">Đang kiểm tra quyền truy cập…</p>;
  }

  if (!hasPermission("reports.view")) {
    return (
      <div role="alert" className="space-y-2">
        <h1 className="text-2xl font-bold text-gray-900">Doanh thu y bác sĩ</h1>
        <p className="text-sm text-slate-600">
          Bạn chưa có quyền xem báo cáo doanh thu bác sĩ. Liên hệ quản trị viên để được cấp quyền.
        </p>
      </div>
    );
  }

  if (!clinicId) {
    return <p className="text-sm text-slate-600">Chọn chi nhánh để xem doanh thu y bác sĩ.</p>;
  }

  return <DoctorRevenueView key={clinicId} clinicId={clinicId} />;
}
