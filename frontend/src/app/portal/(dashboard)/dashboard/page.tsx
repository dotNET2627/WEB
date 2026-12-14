"use client";

import Link from "next/link";
import { redirect } from "next/navigation";
import { useState } from "react";
import { PortalCodeForm } from "@/features/portal/PortalCodeForm";
import { usePortalData } from "@/features/portal/PortalRecords";

export default function PortalDashboard() {
  const [attempt, setAttempt] = useState(0);
  const account = usePortalData<{ hasLinkedRecord: boolean }>("account", attempt);

  if (!account?.data) {
    return account?.error ? (
      <div>
        <p role="alert" className="text-sm text-rose-800">{account.error}</p>
        <button type="button" className="mt-3 text-sm font-semibold text-teal-800 underline" onClick={() => setAttempt((count) => count + 1)}>Thử lại</button>
      </div>
    ) : <p role="status" className="text-sm text-slate-600">Đang mở hồ sơ của bạn…</p>;
  }

  if (!account.data.hasLinkedRecord) {
    return (
      <section className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
        <p className="text-sm font-medium text-teal-800">Cổng bệnh nhân</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Chưa liên kết hồ sơ</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">
          Nhận mã qua email để xem lịch hẹn và toa thuốc. Nếu đã có mã từ phòng khám, bạn có thể nhập ngay bên dưới.
        </p>
        <Link href="/portal/booking" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline">Chưa có hồ sơ? Tạo hồ sơ tại chi nhánh</Link>
        <div className="mt-5"><PortalCodeForm linkAccount returnUrl="/portal/dashboard" /></div>
      </section>
    );
  }

  redirect("/portal/records");
}
