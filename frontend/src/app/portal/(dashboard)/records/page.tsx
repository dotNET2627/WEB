"use client";

import { useState } from "react";
import { Records, usePortalData } from "@/features/portal/PortalRecords";
import { CalendarDays, ClipboardList, Layers, Pill } from "lucide-react";
import { dateTime, type Profile, type Visit, type Prescription, type PortalMedicalHistory, type PortalTooth } from "@/features/portal/portal-types";
import { toothConditionLabel, toothSurfaceLabel } from "@/features/portal/portal-status";
import { VisitList } from "@/features/portal/VisitList";
import { PrescriptionCard } from "@/features/portal/PrescriptionCard";
import { EmptyState, ErrorState, ListSkeleton } from "@/features/portal/PortalStates";
import { PortalOdontogram } from "@/features/portal/PortalOdontogram";
import {
  portalCardPadded,
  PortalPageHeader,
  PortalSectionHeading,
  BranchTag,
  VerificationBadge,
} from "@/components/portal/portal-ui";

export default function PortalRecordsPage() {
  const [revision, setRevision] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const profile = usePortalData<Profile>("me", attempt);
  const medicalHistory = usePortalData<PortalMedicalHistory[]>("medical-history", revision);
  const odontogram = usePortalData<PortalTooth[]>("odontogram", revision);
  const retryBlocks = () => setRevision((count) => count + 1);

  if (!profile?.data) {
    return (
      <div className="space-y-6">
        {profile?.error ? (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <p>{profile.error}</p>
            <button type="button" className="mt-3 font-semibold underline" onClick={() => setAttempt((count) => count + 1)}>Thử lại</button>
          </div>
        ) : <p role="status" className="text-sm text-slate-600">Đang mở hồ sơ của bạn…</p>}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PortalPageHeader
        eyebrow="Cổng bệnh nhân"
        title={`Sổ khám của ${profile.data.fullName}`}
        description="Lịch hẹn, toa thuốc, bệnh sử và sơ đồ răng của bạn trong một nơi."
        meta={
          <>
            <BranchTag name={profile.data.clinicName} />
            {profile.data.verificationStatus === "Pending" && <VerificationBadge status={profile.data.verificationStatus} />}
          </>
        }
      />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Records<Visit> key={revision} title="Lịch hẹn của tôi" icon={<CalendarDays size={20} aria-hidden="true" />}
          resource="appointments" empty="Bạn chưa có lịch hẹn tại phòng khám này." render={(items) => (
            <VisitList visits={[...items].sort((a, b) => +new Date(b.startsAt) - +new Date(a.startsAt))} />
          )} />
        <Records<Prescription> key={`rx-${revision}`} title="Toa thuốc của tôi" icon={<Pill size={20} aria-hidden="true" />}
          resource="prescriptions" empty="Bạn chưa có toa thuốc được phát hành tại phòng khám này." render={(items) => (
            <div className="mt-4 space-y-3">
              {[...items].sort((a, b) => +new Date(b.issuedAt ?? 0) - +new Date(a.issuedAt ?? 0)).map((order) => (
                <PrescriptionCard key={order.code} order={order} />
              ))}
            </div>
          )} />
      </div>
      <section className={`${portalCardPadded} min-w-0`}>
        <PortalSectionHeading icon={ClipboardList} title="Bệnh sử" />
        {medicalHistory?.error ? <ErrorState message={medicalHistory.error} onRetry={retryBlocks} />
          : !medicalHistory?.data ? <ListSkeleton />
          : medicalHistory.data.length === 0 ? <EmptyState message="Bạn chưa có bệnh sử nào được ghi nhận tại phòng khám này." />
          : (
            <ul className="mt-4 grid gap-3 text-sm md:grid-cols-2">
              {medicalHistory.data.map((item, index) => (
                <li key={`${item.name}/${index}`} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-semibold text-slate-900">{item.name}</p>
                    {item.severity && <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200">Mức độ: {item.severity}</span>}
                  </div>
                  <p className="mt-1 text-slate-600">{item.type}</p>
                  {item.note && <p className="mt-1.5 leading-relaxed text-slate-700">{item.note}</p>}
                  <time dateTime={item.updatedAt} className="mt-2 block text-xs text-slate-500">Cập nhật {dateTime.format(new Date(item.updatedAt))}</time>
                </li>
              ))}
            </ul>
          )}
      </section>
      <section className={`${portalCardPadded} min-w-0`}>
        <PortalSectionHeading icon={Layers} title="Sơ đồ răng" description="Tóm tắt tình trạng răng đã ghi nhận." />
        {odontogram?.error ? <ErrorState message={odontogram.error} onRetry={retryBlocks} />
          : !odontogram?.data ? <ListSkeleton />
          : odontogram.data.length === 0 ? <EmptyState message="Bạn chưa có dữ liệu sơ đồ răng tại phòng khám này." />
          : (
            <>
              <div className="mt-4"><PortalOdontogram teeth={odontogram.data} onRetry={retryBlocks} /></div>
              <ul className="mt-5 grid gap-2 text-sm md:grid-cols-2">
                {odontogram.data.map((tooth) => {
                  const surfaces = tooth.surfaces.map(toothSurfaceLabel).filter(Boolean);
                  return (
                    <li key={tooth.toothNumber} className="rounded-xl border border-slate-200 p-3">
                      <p className="font-semibold text-slate-900">Răng {tooth.toothNumber} · {toothConditionLabel(tooth.condition)}</p>
                      {surfaces.length > 0 && <p className="mt-1 text-slate-600">Mặt răng: {surfaces.join(", ")}</p>}
                      {tooth.note && <p className="mt-1 text-slate-700">{tooth.note}</p>}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
      </section>
    </div>
  );
}
