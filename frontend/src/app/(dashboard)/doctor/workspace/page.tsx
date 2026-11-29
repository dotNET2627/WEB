"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarRange, ClipboardList, Stethoscope } from "lucide-react";
import { StatusTag, type StatusVariant } from "@/components/ui/status-tag";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { clinicDate } from "@/lib/format";
import { appointmentService } from "@/services/appointment-service";
import type { AppointmentStatus, TodayAppointment } from "@/types/appointment";

const statusLabels: Record<AppointmentStatus, { label: string; variant: StatusVariant }> = {
  Pending: { label: "Chờ xác nhận", variant: "neutral" },
  Confirmed: { label: "Chưa check-in", variant: "neutral" },
  CheckedIn: { label: "Chờ khám", variant: "info" },
  InProgress: { label: "Đang khám", variant: "warning" },
  Completed: { label: "Đã hoàn thành", variant: "success" },
  Cancelled: { label: "Đã hủy", variant: "neutral" },
  NoShow: { label: "Vắng mặt", variant: "neutral" }
};

const timeFormat = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh"
});

export default function DoctorWorkspacePage() {
  const { user, isLoading, hasPermission } = useAuth();
  if (isLoading) return <p role="status">Đang mở bàn khám…</p>;
  const clinicId = user?.activeClinicId;
  if (!clinicId || clinicId === "00000000-0000-0000-0000-000000000000")
    return <p>Chọn chi nhánh để mở bàn khám.</p>;
  if (!hasPermission("appointments.treat"))
    return <p role="alert">Bạn chưa được cấp quyền sử dụng bàn khám.</p>;

  return <DoctorWorkspace key={clinicId} />;
}

function DoctorWorkspace() {
  const [date, setDate] = useState(() => clinicDate());
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          <Stethoscope className="size-6 text-[var(--color-primary)]" aria-hidden="true" />
          <h1 className="text-2xl font-semibold">Bàn khám bác sĩ</h1>
        </div>
        <div>
          <label htmlFor="doctor-queue-date" className="mb-1 block text-sm font-medium">Ngày khám</label>
          <div className="flex items-center gap-2">
            <CalendarRange className="size-4 text-[var(--color-text-muted)]" aria-hidden="true" />
            <input
              id="doctor-queue-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-teal-600"
            />
          </div>
        </div>
      </div>
      {date ? <DoctorQueue key={date} date={date} /> : <p className="text-sm">Chọn một ngày để xem lịch khám.</p>}
    </section>
  );
}

function DoctorQueue({ date }: { date: string }) {
  const [items, setItems] = useState<TodayAppointment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const { showToast } = useToast();

  useEffect(() => {
    const request = new AbortController();
    appointmentService.getDoctorWorkspace(date, request.signal)
      .then((appointments) => {
        if (!request.signal.aborted) {
          setItems(appointments);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (!request.signal.aborted)
          setError(reason instanceof Error ? reason.message : "Không thể tải lịch khám.");
      });
    return () => request.abort();
  }, [date, revision]);

  async function changeExam(appointment: TodayAppointment) {
    setBusy(appointment.id);
    try {
      if (appointment.status === "CheckedIn") await appointmentService.startDoctorExam(appointment.id);
      else await appointmentService.completeDoctorExam(appointment.id);
      const status = appointment.status === "CheckedIn" ? "InProgress" : "Completed";
      setItems((current) => current?.map((item) => item.id === appointment.id ? { ...item, status } : item) ?? null);
      setRevision((value) => value + 1);
      showToast(appointment.status === "CheckedIn" ? "Đã bắt đầu khám." : "Đã hoàn thành ca khám.", "success");
    } catch (reason) {
      showToast(reason instanceof Error ? reason.message : "Không thể cập nhật ca khám.", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--color-border)] px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <ClipboardList className="size-4" aria-hidden="true" />
          Lịch được phân công
          {items && <span className="text-[var(--color-text-muted)]">({items.length})</span>}
        </h2>
        <button type="button" className="text-sm text-[var(--color-primary)] hover:underline" onClick={() => setRevision((value) => value + 1)}>
          Làm mới
        </button>
      </div>
      {error && <p role="alert" className="px-4 py-3 text-sm text-red-700">{error}</p>}
      {!items && !error && <p role="status" className="px-4 py-3 text-sm">Đang tải lịch khám…</p>}
      {items?.length === 0 && <p className="px-4 py-4 text-sm text-[var(--color-text-muted)]">Không có lịch khám được phân công trong ngày này.</p>}
      {items && items.length > 0 && (
        <ul className="divide-y divide-[var(--color-border)]">
          {items.map((item) => {
            const status = statusLabels[item.status];
            return (
              <li key={item.id} className="grid gap-3 px-4 py-4 sm:grid-cols-[6rem_minmax(0,1fr)_auto] sm:items-start">
                <time dateTime={item.startsAt} className="font-semibold tabular-nums">{timeFormat.format(new Date(item.startsAt))}</time>
                <div className="min-w-0 space-y-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <Link className="font-semibold text-[var(--color-primary)] hover:underline" href={`/patients/${item.patientId}`}>
                      {item.patientName}
                    </Link>
                    <StatusTag variant={status.variant}>{status.label}</StatusTag>
                  </span>
                  {item.reason && <p className="text-sm text-[var(--color-text-muted)]">{item.reason}</p>}
                  {item.plannedServices.length > 0 && (
                    <p className="text-sm">{item.plannedServices.map((service) => service.serviceName).join(", ")}</p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                {(item.status === "InProgress" || item.status === "Completed") && (
                  <Link
                    className="rounded-[var(--radius)] border border-[var(--color-border)] px-3 py-2 text-sm font-semibold hover:bg-slate-50"
                    href={`/prescriptions?patientId=${item.patientId}&appointmentId=${item.id}`}
                  >
                    Đơn thuốc
                  </Link>
                )}
                {(item.status === "CheckedIn" || item.status === "InProgress") && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void changeExam(item)}
                    className="w-fit rounded-[var(--radius)] bg-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-[var(--color-primary-contrast)] focus-visible:outline-2 focus-visible:outline-teal-600 disabled:opacity-50"
                  >
                    {busy === item.id ? "Đang cập nhật…" : item.status === "CheckedIn" ? "Bắt đầu khám" : "Hoàn tất khám"}
                  </button>
                )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
