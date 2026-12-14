"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { PatientShell } from "@/components/portal/patient-shell";
import { usePortalData } from "@/features/portal/PortalRecords";
import { AppointmentBooking } from "@/features/portal/AppointmentBooking";
import { PortalOnboarding } from "@/features/portal/PortalOnboarding";
import { CalendarDays } from "lucide-react";
import type { Doctor, Visit } from "@/features/portal/portal-types";
import { VisitList } from "@/features/portal/VisitList";
import { EmptyState, ErrorState, ListSkeleton } from "@/features/portal/PortalStates";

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
          <ErrorState message={appointments.error} onRetry={() => setRevision((n) => n + 1)} />
        ) : !appointments?.data ? (
          <ListSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState message="Bạn chưa có lịch hẹn nào phù hợp." />
        ) : (
          <VisitList visits={filtered} />
        )}
      </section>
    </div>
  );
}

PortalBookingPage.getLayout = (page: ReactNode) => <PatientShell>{page}</PatientShell>;
