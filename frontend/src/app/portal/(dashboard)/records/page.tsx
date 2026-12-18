"use client";

import { useState } from "react";
import { Records, usePortalData } from "@/features/portal/PortalRecords";
import { CalendarDays, ClipboardList, Layers, Pill } from "lucide-react";
import { dateTime, type Profile, type Visit, type Prescription, type PortalMedicalHistory, type PortalTooth } from "@/features/portal/portal-types";
import { toothConditionLabel, toothSurfaceLabel } from "@/features/portal/portal-status";
import { VisitList } from "@/features/portal/VisitList";
import { PrescriptionCard } from "@/features/portal/PrescriptionCard";
import { EmptyState, ErrorState, ListSkeleton } from "@/features/portal/PortalStates";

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
          <div>
            <p role="alert" className="text-sm text-rose-800">{profile.error}</p>
            <button type="button" className="mt-3 text-sm font-semibold text-teal-800 underline" onClick={() => setAttempt((count) => count + 1)}>Thử lại</button>
          </div>
        ) : <p role="status" className="text-sm text-slate-600">Đang mở hồ sơ của bạn…</p>}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-800">{profile.data.clinicName}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Sổ khám của {profile.data.fullName}</h1>
        {profile.data.verificationStatus === "Pending" && (
          <p className="mt-3 inline-flex rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
            Chưa xác minh · phòng khám sẽ xác minh khi bạn đến
          </p>
        )}
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Records<Visit> key={revision} title="Lịch hẹn của tôi" icon={<CalendarDays size={20} className="text-teal-700" aria-hidden="true" />}
          resource="appointments" empty="Bạn chưa có lịch hẹn tại phòng khám này." render={(items) => (
            <VisitList visits={[...items].sort((a, b) => +new Date(b.startsAt) - +new Date(a.startsAt))} />
          )} />
        <Records<Prescription> key={`rx-${revision}`} title="Toa thuốc của tôi" icon={<Pill size={20} className="text-teal-700" aria-hidden="true" />}
          resource="prescriptions" empty="Bạn chưa có toa thuốc được phát hành tại phòng khám này." render={(items) => (
            <div className="mt-4 space-y-4">
              {[...items].sort((a, b) => +new Date(b.issuedAt ?? 0) - +new Date(a.issuedAt ?? 0)).map((order) => (
                <PrescriptionCard key={order.code} order={order} />
              ))}
            </div>
          )} />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-slate-900">
            <ClipboardList size={20} className="text-teal-700" aria-hidden="true" />Bệnh sử
          </h2>
          {medicalHistory?.error ? <ErrorState message={medicalHistory.error} onRetry={retryBlocks} />
            : !medicalHistory?.data ? <ListSkeleton />
            : medicalHistory.data.length === 0 ? <EmptyState message="Bạn chưa có bệnh sử nào được ghi nhận tại phòng khám này." />
            : (
              <ul className="mt-4 divide-y divide-slate-200 text-sm">
                {medicalHistory.data.map((item, index) => (
                  <li key={`${item.name}/${index}`} className="py-3">
                    <p className="font-medium">{item.name}</p>
                    <p className="mt-1 text-slate-600">{item.type}{item.severity ? ` · Mức độ: ${item.severity}` : ""}</p>
                    {item.note && <p className="mt-1 text-slate-700">{item.note}</p>}
                    <time dateTime={item.updatedAt} className="mt-1 block text-slate-500">Cập nhật {dateTime.format(new Date(item.updatedAt))}</time>
                  </li>
                ))}
              </ul>
            )}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-slate-900">
            <Layers size={20} className="text-teal-700" aria-hidden="true" />Sơ đồ răng
          </h2>
          {odontogram?.error ? <ErrorState message={odontogram.error} onRetry={retryBlocks} />
            : !odontogram?.data ? <ListSkeleton />
            : odontogram.data.length === 0 ? <EmptyState message="Bạn chưa có dữ liệu sơ đồ răng tại phòng khám này." />
            : (
              <ul className="mt-4 divide-y divide-slate-200 text-sm">
                {odontogram.data.map((tooth) => {
                  const surfaces = tooth.surfaces.map(toothSurfaceLabel).filter(Boolean);
                  return (
                    <li key={tooth.toothNumber} className="py-3">
                      <p className="font-medium">Răng {tooth.toothNumber} · {toothConditionLabel(tooth.condition)}</p>
                      {surfaces.length > 0 && <p className="mt-1 text-slate-600">Mặt răng: {surfaces.join(", ")}</p>}
                      {tooth.note && <p className="mt-1 text-slate-700">{tooth.note}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
        </section>
      </div>
    </div>
  );
}
