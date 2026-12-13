"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { PatientShell } from "@/components/portal/patient-shell";
import { usePortalData } from "@/features/portal/PortalRecords";
import { AppointmentBooking } from "@/features/portal/AppointmentBooking";
import { PortalOnboarding } from "@/features/portal/PortalOnboarding";
import { CalendarDays } from "lucide-react";
import type { Doctor, Visit } from "@/features/portal/portal-types";

const visitStatus: Record<string, string> = {
  Pending: "Chờ xác nhận", Confirmed: "Đã xác nhận", CheckedIn: "Đã đến",
  InProgress: "Đang khám", Completed: "Đã hoàn thành", Cancelled: "Đã hủy", NoShow: "Vắng mặt"
};

const statusFilterOptions = [
  { value: "all", label: "Tất cả" },
  { value: "upcoming", label: "Sắp tới" },
  { value: "Completed", label: "Hoàn thành" },
  { value: "Cancelled", label: "Đã hủy" },
  { value: "NoShow", label: "Vắng mặt" },
];

function isUpcoming(status: string) {
  return status === "Pending" || status === "Confirmed" || status === "CheckedIn" || status === "InProgress";
}

export default function PortalBookingPage() {
  const [revision, setRevision] = useState(0);
  const [statusFilter, setStatusFilter] = useState("all");
  const account = usePortalData<{ hasLinkedRecord: boolean; fullName: string | null }>("account");
  const doctors = usePortalData<Doctor[]>("doctors");
  const appointments = usePortalData<{ items: Visit[]; page: number; pageSize: number; totalCount: number }>(`appointments?page=1`, revision);

  if (!account?.data) {
    return (
      <div className="space-y-6">
        {account?.error ? <p role="alert" className="text-sm text-rose-800">{account.error}</p>
          : <p role="status" className="text-sm text-slate-600">Đang mở hồ sơ của bạn…</p>}
      </div>
    );
  }

  if (!account.data.hasLinkedRecord) {
    return <PortalOnboarding fullName={account.data.fullName} onCreated={() => window.location.reload()} />;
  }

  const filtered = (appointments?.data?.items ?? []).filter((visit) =>
    statusFilter === "all" ? true : statusFilter === "upcoming" ? isUpcoming(visit.status) : visit.status === statusFilter
  );

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-800">Cổng bệnh nhân</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Đặt lịch khám</h1>
      </header>
      {doctors?.data ? (
        <AppointmentBooking doctors={doctors.data} onBooked={() => setRevision((n) => n + 1)} onExpired={() => { window.location.replace("/portal/login"); }} />
      ) : doctors?.error ? (
        <p role="alert" className="text-sm text-rose-800">{doctors.error}</p>
      ) : (
        <p role="status" className="text-sm text-slate-600">Đang tải thông tin đặt lịch…</p>
      )}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-slate-900">
            <CalendarDays size={20} className="text-teal-700" aria-hidden="true" /> Lịch đã đặt của tôi
          </h2>
          <label className="text-sm font-medium text-slate-600">
            Lọc:
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
              className="ml-2 min-h-10 rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50">
              {statusFilterOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        </div>
        {appointments?.error ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
            <p role="alert" className="text-rose-800">{appointments.error}</p>
            <button type="button" className="font-semibold text-teal-800 underline" onClick={() => setRevision((n) => n + 1)}>Thử lại</button>
          </div>
        ) : !appointments?.data ? (
          <p role="status" className="mt-4 text-sm text-slate-600">Đang tải lịch đã đặt…</p>
        ) : filtered.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">Bạn chưa có lịch hẹn nào phù hợp.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-200 text-sm">
            {filtered.map((visit) => (
              <li key={visit.id} className="flex flex-wrap justify-between gap-2 py-3">
                <div className="min-w-0 break-words">
                  <time dateTime={visit.startsAt} className="font-semibold">{new Date(visit.startsAt).toLocaleString("vi-VN")}</time>
                  {visit.doctorName && <p className="mt-1 text-slate-700">{visit.doctorName}</p>}
                  {visit.reason && <p className="mt-1 text-slate-600">{visit.reason}</p>}
                </div>
                <span className="self-start rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">{visitStatus[visit.status] ?? visit.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

PortalBookingPage.getLayout = (page: ReactNode) => <PatientShell>{page}</PatientShell>;
