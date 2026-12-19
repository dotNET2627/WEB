"use client";

import { useState } from "react";
import { Records, usePortalData } from "@/features/portal/PortalRecords";
import { CalendarDays, CheckCircle2, ClipboardList, Clock, GitCommit, Layers, Pill, Stethoscope } from "lucide-react";
import {
  dateTime,
  type Profile,
  type Visit,
  type Prescription,
  type PortalMedicalHistory,
  type PortalTooth,
  type PortalTreatmentPlan,
  type PortalTreatmentProgress,
} from "@/features/portal/portal-types";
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

const PLAN_STATUS_LABELS: Record<string, { label: string; className: string }> = {
  InProgress: { label: "Đang điều trị", className: "bg-[var(--status-info-bg)] text-[var(--status-info-fg)]" },
  Completed: { label: "Hoàn thành", className: "bg-[var(--status-success-bg)] text-[var(--status-success-fg)]" },
  Paused: { label: "Tạm dừng", className: "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]" },
  Cancelled: { label: "Đã hủy", className: "bg-[var(--status-neutral-bg)] text-[var(--status-neutral-fg)]" },
};

const STEP_STATUS_LABELS: Record<string, { label: string; className: string }> = {
  NotStarted: { label: "Chưa thực hiện", className: "bg-[var(--status-neutral-bg)] text-[var(--status-neutral-fg)]" },
  InProgress: { label: "Đang thực hiện", className: "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]" },
  Completed: { label: "Hoàn thành", className: "bg-[var(--status-success-bg)] text-[var(--status-success-fg)]" },
};

const shortDate = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Ho_Chi_Minh",
});

export default function PortalRecordsPage() {
  const [revision, setRevision] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const profile = usePortalData<Profile>("me", attempt);
  const medicalHistory = usePortalData<PortalMedicalHistory[]>("medical-history", revision);
  const odontogram = usePortalData<PortalTooth[]>("odontogram", revision);
  const treatmentPlans = usePortalData<PortalTreatmentPlan[]>("treatment-plans", revision);
  const treatmentProgress = usePortalData<PortalTreatmentProgress[]>("treatment-progress", revision);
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
        description="Phác đồ điều trị, timeline điều trị, lịch hẹn, toa thuốc, bệnh sử và sơ đồ răng của bạn."
        meta={
          <>
            <BranchTag name={profile.data.clinicName} />
            {profile.data.verificationStatus === "Pending" && <VerificationBadge status={profile.data.verificationStatus} />}
          </>
        }
      />
      {/* Phác đồ điều trị của tôi */}
      <section className={`${portalCardPadded} min-w-0`}>
        <PortalSectionHeading
          icon={Stethoscope}
          title="Phác đồ điều trị của tôi"
          description="Lộ trình điều trị và tiến độ từng giai đoạn do bác sĩ phụ trách lập."
        />
        {treatmentPlans?.error ? (
          <ErrorState message={treatmentPlans.error} onRetry={retryBlocks} />
        ) : !treatmentPlans?.data ? (
          <ListSkeleton />
        ) : treatmentPlans.data.length === 0 ? (
          <EmptyState message="Bạn chưa có phác đồ điều trị nào tại phòng khám này." />
        ) : (
          <div className="mt-4 space-y-4">
            {treatmentPlans.data.map((plan) => {
              const statusInfo = PLAN_STATUS_LABELS[plan.status] ?? {
                label: plan.status,
                className: "bg-[var(--status-neutral-bg)] text-[var(--status-neutral-fg)]",
              };
              const completedSteps = plan.steps.filter((s) => s.status === "Completed").length;
              const progressPct = plan.steps.length > 0 ? Math.round((completedSteps / plan.steps.length) * 100) : 0;

              return (
                <article
                  key={plan.id}
                  className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-[var(--color-text)]">{plan.name}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-text-muted)]">
                        {plan.doctorName && <span>Bác sĩ: <strong className="text-[var(--color-text)]">{plan.doctorName}</strong></span>}
                        <span>Bắt đầu: {shortDate.format(new Date(plan.startDate))}</span>
                        {plan.endDate && <span>Dự kiến xong: {shortDate.format(new Date(plan.endDate))}</span>}
                      </div>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusInfo.className}`}>
                      {statusInfo.label}
                    </span>
                  </div>

                  {plan.notes && (
                    <p className="rounded-lg bg-[var(--color-surface-muted)] px-3 py-2 text-sm text-[var(--color-text-muted)]">
                      {plan.notes}
                    </p>
                  )}

                  {plan.steps.length > 0 && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
                        <span>Tiến độ thực hiện</span>
                        <span className="font-semibold text-brand">
                          {completedSteps}/{plan.steps.length} bước ({progressPct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--color-surface-muted)]">
                        <div
                          className="h-full rounded-full bg-brand transition-all"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>

                      <ol className="relative ml-2.5 space-y-3 border-l-2 border-[var(--color-border)] pl-5 pt-1">
                        {plan.steps.map((step, idx) => {
                          const stepBadge = STEP_STATUS_LABELS[step.status] ?? {
                            label: step.status,
                            className: "bg-[var(--status-neutral-bg)] text-[var(--status-neutral-fg)]",
                          };
                          const isDone = step.status === "Completed";
                          const isDoing = step.status === "InProgress";
                          return (
                            <li key={step.id} className="relative">
                              <span
                                className={`absolute -left-[29px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                                  isDone
                                    ? "bg-brand text-white"
                                    : isDoing
                                    ? "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)] ring-2 ring-[var(--status-warning-fg)]/30"
                                    : "border border-[var(--color-border-input)] bg-white text-[var(--color-text-muted)]"
                                }`}
                              >
                                {isDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : isDoing ? <Clock className="h-3 w-3" /> : idx + 1}
                              </span>
                              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-sm font-medium text-[var(--color-text)]">{step.stepName}</p>
                                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${stepBadge.className}`}>
                                    {stepBadge.label}
                                  </span>
                                </div>
                                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[var(--color-text-muted)]">
                                  {step.toothNumber && <span>Răng: <strong className="text-[var(--color-text)]">{step.toothNumber}</strong></span>}
                                  {step.doctorName && <span>Bác sĩ: {step.doctorName}</span>}
                                </div>
                                {step.notes && (
                                  <p className="mt-1.5 text-xs text-[var(--color-text-muted)]">{step.notes}</p>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Timeline lịch sử điều trị */}
      <section className={`${portalCardPadded} min-w-0`}>
        <PortalSectionHeading
          icon={GitCommit}
          title="Timeline điều trị"
          description="Nhật ký các lần điều trị đã thực hiện và kế hoạch buổi tiếp theo."
        />
        {treatmentProgress?.error ? (
          <ErrorState message={treatmentProgress.error} onRetry={retryBlocks} />
        ) : !treatmentProgress?.data ? (
          <ListSkeleton />
        ) : treatmentProgress.data.length === 0 ? (
          <EmptyState message="Bạn chưa có nhật ký điều trị nào tại phòng khám này." />
        ) : (
          <ol className="relative ml-2.5 mt-4 space-y-4 border-l-2 border-[var(--color-border)] pl-5">
            {treatmentProgress.data.map((entry) => (
              <li key={entry.id} className="relative">
                <span className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-brand ring-2 ring-brand/20" />
                <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] p-3.5 text-sm space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <time className="font-semibold text-[var(--color-text)]">
                      {shortDate.format(new Date(`${entry.date}T00:00:00+07:00`))}
                    </time>
                    {entry.doctorName && (
                      <span className="text-xs font-medium text-brand">{entry.doctorName}</span>
                    )}
                  </div>
                  {entry.currentTreatment && (
                    <p className="text-[var(--color-text)]">
                      <span className="font-medium text-[var(--color-text-muted)]">Đã thực hiện: </span>
                      {entry.currentTreatment}
                    </p>
                  )}
                  {entry.nextTreatment && (
                    <p className="text-[var(--color-text-muted)]">
                      <span className="font-medium">Kế hoạch tiếp theo: </span>
                      {entry.nextTreatment}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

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
