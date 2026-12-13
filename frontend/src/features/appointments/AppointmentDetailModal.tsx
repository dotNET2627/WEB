"use client";

import { useState } from "react";
import Link from "next/link";
import { Drawer } from "@/components/ui/drawer";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/toast";
import { appointmentService } from "@/services/appointment-service";
import type { AppointmentListItem } from "@/types/appointment";

interface Props {
  appointment: AppointmentListItem;
  onClose: () => void;
  onChanged?: () => void;
}

const STATUS_LABELS: Record<string, string> = {
  Pending: "Chờ xác nhận",
  pending: "Chờ xác nhận",
  Confirmed: "Đã xác nhận",
  confirmed: "Đã xác nhận",
  CheckedIn: "Đã đến",
  checkedIn: "Đã đến",
  InProgress: "Đang khám",
  inProgress: "Đang khám",
  Completed: "Hoàn thành",
  completed: "Hoàn thành",
  Cancelled: "Đã huỷ",
  cancelled: "Đã huỷ",
  NoShow: "Vắng mặt",
  noShow: "Vắng mặt",
};

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export function AppointmentDetailModal({ appointment, onClose, onChanged }: Props) {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canTreat = hasPermission("appointments.treat");
  const canPrescribe = hasPermission("prescriptions.create");
  const canInvoice = hasPermission("invoices.create");

  const canStart = canTreat && appointment.status === "CheckedIn";
  const canComplete = canTreat && appointment.status === "InProgress";

  async function run(action: "start" | "complete") {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (action === "start") {
        await appointmentService.startDoctorExam(appointment.id);
        showToast("Đã bắt đầu ca khám.", "success");
      } else {
        await appointmentService.completeDoctorExam(appointment.id);
        showToast("Đã hoàn tất ca khám.", "success");
      }
      onChanged?.();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Không cập nhật được trạng thái ca khám.");
    } finally {
      setBusy(false);
    }
  }

  const linkClass = "inline-flex items-center justify-center rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition";

  return (
    <Drawer
      isOpen
      onClose={onClose}
      title="Chi tiết lịch hẹn"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Đóng
          </button>
          {canStart && (
            <button
              type="button"
              onClick={() => void run("start")}
              disabled={busy}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-50"
            >
              {busy ? "Đang lưu..." : "Bắt đầu khám"}
            </button>
          )}
          {canComplete && (
            <button
              type="button"
              onClick={() => void run("complete")}
              disabled={busy}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-50"
            >
              {busy ? "Đang lưu..." : "Hoàn tất khám"}
            </button>
          )}
        </>
      }
    >
      <dl className="divide-y divide-slate-100">
        <Row label="Trạng thái">
          <span className="font-medium text-slate-800">
            {STATUS_LABELS[appointment.status] ?? appointment.status}
          </span>
        </Row>
        {appointment.reason && <Row label="Lý do">{appointment.reason}</Row>}
        <Row label="Bắt đầu">{formatDateTime(appointment.startsAt)}</Row>
        {appointment.endsAt && <Row label="Kết thúc">{formatDateTime(appointment.endsAt)}</Row>}
        <Row label="Bệnh nhân">{appointment.patientName ?? appointment.patientId}</Row>
        <Row label="Bác sĩ">{appointment.doctorName ?? appointment.doctorId}</Row>
      </dl>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mt-5 space-y-2 border-t border-slate-100 pt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Thao tác nhanh</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {hasPermission("patients.read") && (
            <Link href={`/patients/${appointment.patientId}`} className={linkClass}>
              Mở hồ sơ bệnh nhân
            </Link>
          )}
          {canPrescribe && (
            <Link
              href={`/prescriptions?patientId=${appointment.patientId}&appointmentId=${appointment.id}`}
              className={linkClass}
            >
              Kê đơn thuốc
            </Link>
          )}
          {canInvoice && (
            <Link
              href={`/invoices?patientId=${appointment.patientId}&appointmentId=${appointment.id}${
                appointment.patientName ? `&patientName=${encodeURIComponent(appointment.patientName)}` : ""
              }`}
              className={linkClass}
            >
              Tạo hóa đơn
            </Link>
          )}
        </div>
      </div>
    </Drawer>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(5rem,0.7fr)_minmax(0,1fr)] gap-3 py-3">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="min-w-0 wrap-break-word text-sm text-slate-800">{children}</dd>
    </div>
  );
}
