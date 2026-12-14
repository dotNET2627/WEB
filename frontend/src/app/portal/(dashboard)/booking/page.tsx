"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { PatientShell } from "@/components/portal/patient-shell";
import { usePortalData } from "@/features/portal/PortalRecords";
import { AppointmentBooking } from "@/features/portal/AppointmentBooking";
import { PortalOnboarding } from "@/features/portal/PortalOnboarding";
import { CalendarDays } from "lucide-react";
import type { Doctor, Page, Visit } from "@/features/portal/portal-types";
import { VisitList } from "@/features/portal/VisitList";
import { EmptyState, ErrorState, ListSkeleton } from "@/features/portal/PortalStates";
import { PortalError, requestPortal } from "@/lib/portal-client";

function isUpcoming(status: string) {
  return status === "Pending" || status === "Confirmed" || status === "CheckedIn" || status === "InProgress";
}

export default function PortalBookingPage() {
  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const account = usePortalData<{ hasLinkedRecord: boolean; fullName: string | null }>("account");
  const doctors = usePortalData<Doctor[]>("doctors");

  // ponytail: tải đủ mọi trang lịch hẹn (tối đa 10 trang) rồi mới lọc tab client-side; lọc mỗi trang 1 là mất lịch trang sau.
  const [visits, setVisits] = useState<Visit[]>();
  const [appointmentsError, setAppointmentsError] = useState("");
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const all: Visit[] = [];
        let fetched = 0;
        let total = Infinity;
        for (let page = 1; page <= 10 && fetched < total; page++) {
          const data = await requestPortal<Page<Visit>>(`appointments?page=${page}`);
          total = data.totalCount;
          fetched += data.items.length;
          all.push(...data.items);
          if (data.items.length === 0) break;
        }
        if (!cancelled) { setVisits(all); setAppointmentsError(""); }
      } catch (cause) {
        if (cause instanceof PortalError && cause.status === 401) { window.location.replace("/portal/login"); return; }
        if (!cancelled) setAppointmentsError(cause instanceof Error ? cause.message : "Không thể tải danh sách lịch hẹn. Hãy thử lại.");
      }
    })();
    return () => { cancelled = true; };
  }, [revision]);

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

  const filtered = (visits ?? []).filter((visit) => (tab === "upcoming" ? isUpcoming(visit.status) : !isUpcoming(visit.status)));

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
          <div role="tablist" aria-label="Lọc lịch hẹn" className="flex gap-2">
            {([
              { value: "upcoming", label: "Sắp tới" },
              { value: "past", label: "Đã qua" },
            ] as const).map((o) => (
              <button key={o.value} type="button" role="tab" aria-selected={tab === o.value}
                onClick={() => setTab(o.value)}
                className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${tab === o.value ? "bg-teal-700 text-white" : "border border-slate-300 text-slate-700 hover:bg-slate-50"}`}>
                {o.label}
              </button>
            ))}
          </div>
        </div>
        {appointmentsError ? (
          <ErrorState message={appointmentsError} onRetry={() => setRevision((n) => n + 1)} />
        ) : !visits ? (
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
