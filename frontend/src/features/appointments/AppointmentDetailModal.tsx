"use client";

import { Drawer } from "@/components/ui/drawer";
import type { AppointmentListItem } from "@/types/appointment";

interface Props {
  appointment: AppointmentListItem;
  onClose: () => void;
}

const STATUS_LABELS: Record<string, string> = {
  Pending: "Chờ xác nhận",
  pending: "Chờ xác nhận",
  Confirmed: "Đã xác nhận",
  confirmed: "Đã xác nhận",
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

export function AppointmentDetailModal({ appointment, onClose }: Props) {
  return (
    <Drawer isOpen onClose={onClose} title="Chi tiết lịch hẹn">
        <dl className="divide-y divide-slate-100 px-6">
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
