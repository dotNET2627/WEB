"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Calendar, Clock, User } from "lucide-react";
import { StatusTag } from "@/components/ui/status-tag";
import { appointmentService } from "@/services/appointment-service";
import { useAuth } from "@/hooks/useAuth";
import type { PagedResponse } from "@/types/api";
import type { AppointmentStatus, PatientAppointmentRecord } from "@/types/appointment";

const statusLabels: Record<AppointmentStatus, string> = {
  Pending: "Chờ xác nhận",
  Confirmed: "Đã xác nhận",
  CheckedIn: "Đã đến",
  InProgress: "Đang điều trị",
  Completed: "Đã hoàn thành",
  Cancelled: "Đã hủy",
  NoShow: "Vắng mặt"
};

const dateTimeFormat = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh"
});

export function PatientAppointmentsTab({ patientId }: { patientId: string }) {
  const { user } = useAuth();
  return <AppointmentHistory key={`${user?.activeClinicId ?? ""}:${patientId}`} patientId={patientId} />;
}

function AppointmentHistory({ patientId }: { patientId: string }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<PagedResponse<PatientAppointmentRecord> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const request = new AbortController();
    appointmentService.getPatientHistory(patientId, page, request.signal)
      .then((data) => {
        if (!request.signal.aborted) setResult(data);
      })
      .catch((failure: unknown) => {
        if (!request.signal.aborted)
          setError(failure instanceof Error ? failure.message : "Không thể tải lịch sử khám.");
      });

    return () => request.abort();
  }, [patientId, page]);

  function changePage(next: number) {
    setResult(null);
    setError(null);
    setPage(next);
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="flex items-center gap-2">
          <Calendar className="size-5 text-[var(--color-primary)]" />
          <h3 className="text-lg font-semibold">Lịch sử khám và lịch hẹn</h3>
          {result && <span className="text-sm text-[var(--color-text-muted)]">{result.totalCount} lịch hẹn</span>}
        </div>
        <Link href="/dental/appointments" className="text-sm font-medium text-[var(--color-primary)] hover:underline">
          Mở lịch hẹn
        </Link>
      </div>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!result && !error && <p role="status" className="text-sm">Đang tải lịch sử khám…</p>}
      {result?.totalCount === 0 && <p className="text-sm text-[var(--color-text-muted)]">Bệnh nhân chưa có lịch hẹn tại chi nhánh này.</p>}

      {result?.items.map((appointment) => (
        <article key={appointment.id} className="space-y-2 p-4 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="flex items-center gap-2">
              <Clock className="size-4" />
              <time dateTime={appointment.startsAt}>{dateTimeFormat.format(new Date(appointment.startsAt))}</time>
              <StatusTag variant={appointment.status === "Completed" ? "success" : "info"}>
                {statusLabels[appointment.status]}
              </StatusTag>
            </div>
            {appointment.doctorName && <span className="flex items-center gap-2"><User className="size-4" />{appointment.doctorName}</span>}
          </div>
          {!!appointment.plannedServices.length && (
            <p className="text-sm">{appointment.plannedServices.map((service) => service.serviceName).join(", ")}</p>
          )}
          {appointment.reason && <p className="text-sm text-[var(--color-text-muted)]">{appointment.reason}</p>}
        </article>
      ))}

      {result && (page > 1 || page * result.pageSize < result.totalCount) && (
        <nav className="flex items-center justify-end gap-4 text-sm" aria-label="Phân trang lịch sử khám">
          <button type="button" className="underline disabled:no-underline disabled:opacity-50" disabled={page === 1} onClick={() => changePage(page - 1)}>Trang trước</button>
          <span>Trang {page}</span>
          <button type="button" className="underline disabled:no-underline disabled:opacity-50" disabled={page * result.pageSize >= result.totalCount} onClick={() => changePage(page + 1)}>Trang sau</button>
        </nav>
      )}
    </section>
  );
}
