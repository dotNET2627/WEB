"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { PatientShell } from "@/components/portal/patient-shell";
import { usePortalData } from "@/features/portal/PortalRecords";
import { AppointmentBooking } from "@/features/portal/AppointmentBooking";
import { PortalOnboarding } from "@/features/portal/PortalOnboarding";
import { CalendarDays } from "lucide-react";
import type { Doctor, Page, PortalClinic, Profile, Visit } from "@/features/portal/portal-types";
import { VisitList } from "@/features/portal/VisitList";
import { EmptyState, LockedState, ErrorState, ListSkeleton } from "@/features/portal/PortalStates";
import { PortalError, requestPortal } from "@/lib/portal-client";
import { portalCardPadded, PortalPageHeader, PortalSectionHeading } from "@/components/portal/portal-ui";

function isUpcoming(status: string) {
  return status === "Pending" || status === "Confirmed" || status === "CheckedIn" || status === "InProgress";
}

export default function PortalBookingPage() {
  const [revision, setRevision] = useState(0);
  const account = usePortalData<{ hasLinkedRecord: boolean; fullName: string | null; locked?: boolean }>("account");

  if (!account?.data) {
    return (
      <div className="space-y-6">
        {account?.error ? <p role="alert" className="text-sm text-rose-800">{account.error}</p>
          : <p role="status" className="text-sm text-slate-600">Đang mở hồ sơ của bạn…</p>}
      </div>
    );
  }

  if (account.data.locked) {
    return <LockedState />;
  }

  if (!account.data.hasLinkedRecord) {
    return <PortalOnboarding fullName={account.data.fullName} onCreated={() => window.location.reload()} />;
  }

  return <LinkedBooking accountName={account.data.fullName} revision={revision} onBooked={() => setRevision((n) => n + 1)} />;
}

function LinkedBooking({ accountName, revision, onBooked }: { accountName: string | null; revision: number; onBooked: () => void }) {
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const profile = usePortalData<Profile>("me");
  const [pickedClinicId, setPickedClinicId] = useState<string>();
  const [joinedClinics, setJoinedClinics] = useState<Set<string>>(() => new Set());
  const [joiningClinicId, setJoiningClinicId] = useState<string | null>(null);
  const [doctors, setDoctors] = useState<Doctor[]>();
  const [doctorsError, setDoctorsError] = useState("");
  const [doctorsLoading, setDoctorsLoading] = useState(true);
  const [doctorsRevision, setDoctorsRevision] = useState(0);
  const [visits, setVisits] = useState<Visit[]>();
  const [appointmentsError, setAppointmentsError] = useState("");
  const [clinicFilter, setClinicFilter] = useState("");

  const profileClinics = profile?.data?.clinics ?? [];
  const clinics: PortalClinic[] = profileClinics.map((clinic) =>
    joinedClinics.has(clinic.id) ? { ...clinic, joined: true } : clinic);
  const branchAware = clinics.length > 0;
  const defaultClinicId = profile?.data?.currentClinicId ?? clinics.find((clinic) => clinic.joined)?.id ?? clinics[0]?.id;
  const selectedClinicId = pickedClinicId ?? defaultClinicId;
  const doctorsResource = branchAware && selectedClinicId
    ? `doctors?clinicId=${encodeURIComponent(selectedClinicId)}`
    : "doctors";

  useEffect(() => {
    const controller = new AbortController();
    setDoctorsLoading(true);
    setDoctorsError("");
    void requestPortal<Doctor[]>(doctorsResource, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setDoctors(data);
        setDoctorsLoading(false);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        if (cause instanceof PortalError && cause.status === 401) { window.location.replace("/portal/login"); return; }
        setDoctorsError(cause instanceof PortalError ? cause.message : "Không tải được thông tin đặt lịch.");
        setDoctorsLoading(false);
      });
    return () => controller.abort();
  }, [doctorsResource, doctorsRevision]);

  // ponytail: tải đủ mọi trang lịch hẹn (tối đa 10 trang) rồi mới lọc tab client-side; lọc mỗi trang 1 là mất lịch trang sau.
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

  async function joinClinic(clinicId: string) {
    setJoiningClinicId(clinicId);
    try {
      await requestPortal<void>(`patient/clinics/${clinicId}`, { method: "POST" });
      setJoinedClinics((previous) => new Set(previous).add(clinicId));
      setDoctorsRevision((value) => value + 1);
    } finally {
      setJoiningClinicId(null);
    }
  }

  const clinicOptions = visits
    ? [...new Map(visits
        .filter((visit) => visit.clinicName && (visit.clinicId || visit.clinicName))
        .map((visit) => [visit.clinicId ?? visit.clinicName!, visit.clinicName!])).entries()]
        .map(([id, name]) => ({ id, name }))
    : [];
  const branchVisits = (visits ?? []).filter((visit) => !clinicFilter || (visit.clinicId ?? visit.clinicName) === clinicFilter);
  const filtered = branchVisits.filter((visit) => (tab === "upcoming" ? isUpcoming(visit.status) : !isUpcoming(visit.status)));

  return (
    <div className="space-y-6">
      <PortalPageHeader
        eyebrow="Cổng bệnh nhân"
        title="Đặt lịch khám"
        description="Chọn chi nhánh, bác sĩ, ngày và khung giờ còn trống; phòng khám sẽ xác nhận yêu cầu của bạn."
      />
      <AppointmentBooking
        doctors={doctors ?? []}
        doctorsLoading={doctorsLoading}
        doctorsError={doctorsError}
        clinics={branchAware ? clinics : undefined}
        selectedClinicId={selectedClinicId}
        onClinicChange={(clinicId) => { setPickedClinicId(clinicId); setClinicFilter(""); }}
        onJoinClinic={joinClinic}
        joiningClinicId={joiningClinicId}
        onBooked={onBooked}
        onExpired={() => { window.location.replace("/portal/login"); }}
      />
      <section className={`${portalCardPadded} scroll-mt-4`} id="my-appointments">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <PortalSectionHeading
            icon={CalendarDays}
            title="Lịch đã đặt của tôi"
            description={accountName ? `Theo dõi các lịch hẹn của ${accountName}${clinicOptions.length > 1 ? " trên mọi chi nhánh" : ""}.` : undefined}
          />
          <div role="group" aria-label="Lọc lịch hẹn" className="flex flex-wrap items-center gap-2">
            {clinicOptions.length > 1 && (
              <select aria-label="Lọc theo chi nhánh" className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 focus-visible:outline-2 focus-visible:outline-teal-700"
                value={clinicFilter} onChange={(event) => setClinicFilter(event.target.value)}>
                <option value="">Tất cả chi nhánh</option>
                {clinicOptions.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.name}</option>)}
              </select>
            )}
            <div className="flex gap-2">
              {([
                { value: "upcoming", label: "Sắp tới" },
                { value: "past", label: "Đã qua" },
              ] as const).map((o) => (
                <button key={o.value} type="button" aria-pressed={tab === o.value}
                  onClick={() => setTab(o.value)}
                  className={`min-h-11 rounded-xl px-4 text-sm font-semibold transition ${tab === o.value ? "bg-brand text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        {appointmentsError ? (
          <ErrorState message={appointmentsError} onRetry={() => onBooked()} />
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
