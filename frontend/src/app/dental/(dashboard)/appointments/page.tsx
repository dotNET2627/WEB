"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarDays, ClipboardCheck } from "lucide-react";
import { AppointmentsView } from "@/features/appointments/AppointmentsView";
import { ReceptionView } from "@/features/reception/ReceptionView";
import { useAuth } from "@/hooks/useAuth";

export default function AppointmentsPage() {
  return (
    <Suspense fallback={<p role="status">Đang tải lịch hẹn…</p>}>
      <AppointmentWorkspace />
    </Suspense>
  );
}

const tabs = [
  { id: "appointments", href: "/dental/appointments", label: "Lịch hẹn", icon: CalendarDays, permission: "appointments.read" },
  { id: "reception", href: "/dental/appointments?tab=reception", label: "Tiếp đón & Check-in", icon: ClipboardCheck, permission: "reception.read" },
];

function AppointmentWorkspace() {
  const { user, hasPermission, isLoading } = useAuth();
  const requested = useSearchParams().get("tab");
  if (isLoading) return <p role="status">Đang tải lịch hẹn…</p>;
  const available = tabs.filter((tab) => hasPermission(tab.permission));
  const active = available.find((tab) => tab.id === requested) ?? available[0];
  if (!active) return <p role="alert">Bạn chưa có quyền xem lịch hẹn hoặc tiếp đón.</p>;
  if (!user?.activeClinicId) return <p role="status">Chọn phòng khám để xem lịch hẹn.</p>;
  const clinicId = user.activeClinicId;
  return (
    <div className="space-y-5">
      {available.length > 1 && (
        <nav aria-label="Lịch hẹn và tiếp đón" className="grid w-full max-w-sm grid-cols-2 rounded-xl border border-slate-200 bg-white p-1">
          {available.map(({ id, href, label, icon: Icon }) => (
            <Link key={id} href={href} scroll={false} aria-current={active.id === id ? "page" : undefined}
              className={`flex min-h-10 items-center justify-center gap-2 rounded-lg px-2 text-center text-sm font-semibold transition-colors max-[360px]:text-xs sm:px-3 ${
                active.id === id ? "bg-brand-soft text-brand" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}>
              <Icon className="hidden size-4 shrink-0 min-[420px]:block" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>
      )}
      {active.id === "reception"
        ? <ReceptionView key={clinicId} clinicId={clinicId} />
        : <AppointmentsView key={clinicId} />}
    </div>
  );
}
