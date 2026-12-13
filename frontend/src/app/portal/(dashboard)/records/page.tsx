"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { PatientShell } from "@/components/portal/patient-shell";
import { Records, usePortalData } from "@/features/portal/PortalRecords";
import { CalendarDays, Pill } from "lucide-react";
import type { Profile, Visit, Prescription, PortalMedicalHistory, PortalTooth } from "@/features/portal/portal-types";

const visitStatus: Record<string, string> = {
  Pending: "Chờ xác nhận", Confirmed: "Đã xác nhận", CheckedIn: "Đã đến",
  InProgress: "Đang khám", Completed: "Đã hoàn thành", Cancelled: "Đã hủy", NoShow: "Vắng mặt"
};

export default function PortalRecordsPage() {
  const [revision, setRevision] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const profile = usePortalData<Profile>("me", attempt);
  const medicalHistory = usePortalData<PortalMedicalHistory[]>("medical-history", revision);
  const odontogram = usePortalData<PortalTooth[]>("odontogram", revision);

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
        {profile.data.patientCode && <p className="mt-2 text-sm text-slate-600">Mã bệnh nhân {profile.data.patientCode}</p>}
        {profile.data.verificationStatus === "Pending" && (
          <p className="mt-3 inline-flex rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
            Chưa xác minh · phòng khám sẽ xác minh khi bạn đến
          </p>
        )}
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Records<Visit> key={revision} title="Lịch hẹn của tôi" icon={<CalendarDays size={20} className="text-teal-700" aria-hidden="true" />}
          resource="appointments" empty="Bạn chưa có lịch hẹn tại phòng khám này." render={(items) => (
            <ul className="mt-4 divide-y divide-slate-200 text-sm">
              {items.map((visit) => (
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
          )} />
        <Records<Prescription> title="Toa thuốc của tôi" icon={<Pill size={20} className="text-teal-700" aria-hidden="true" />}
          resource="prescriptions" empty="Bạn chưa có toa thuốc được phát hành tại phòng khám này." render={(items) => (
            <ul className="mt-4 divide-y divide-slate-200 text-sm">
              {items.map((order) => (
                <li key={order.code} className="py-3">
                  <details>
                    <summary className="cursor-pointer py-1 font-semibold">
                      {order.code} · {order.status === "Dispensed" ? "Đã cấp thuốc" : "Đã phát hành"}
                    </summary>
                    {order.issuedAt && <time dateTime={order.issuedAt} className="block pt-1 text-slate-600">{new Date(order.issuedAt).toLocaleString("vi-VN")}</time>}
                    <ul className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
                      {order.medicines.map((item, index) => (
                        <li key={`${item.name}/${index}`}>
                          <p className="font-medium">{item.name} · {item.quantity} {item.unit}</p>
                          <p className="text-slate-700">{item.dosage}</p>
                          {item.instructions && <p className="text-slate-700">{item.instructions}</p>}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          )} />
      </div>
    </div>

  );
}

PortalRecordsPage.getLayout = (page: ReactNode) => <PatientShell>{page}</PatientShell>;
