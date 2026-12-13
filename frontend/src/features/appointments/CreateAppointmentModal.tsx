"use client";

import { useEffect, useState } from "react";
import { Drawer } from "@/components/ui/drawer";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { appointmentService } from "@/services/appointment-service";
import { dentalServiceApi } from "@/services/dental-service";
import { patientService } from "@/services/patient-service";
import type { Doctor } from "@/types/doctor";
import type { PatientListItem } from "@/types/patient";
import type { DentalService } from "@/types/service";

const DURATIONS = [15, 30, 45, 60, 90];

function pad(value: number) {
  return value.toString().padStart(2, "0");
}

function localParts(date: Date) {
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

function nextQuarter() {
  const date = new Date();
  date.setSeconds(0, 0);
  date.setMinutes(Math.ceil((date.getMinutes() + 1) / 15) * 15);
  return localParts(date);
}

function patientOption(patient: PatientListItem) {
  return {
    value: patient.id,
    label: `${patient.patientCode ? `[${patient.patientCode}] ` : ""}${patient.fullName}${
      patient.phoneNumber ? ` (${patient.phoneNumber})` : ""
    }`,
  };
}

interface Props {
  isOpen: boolean;
  doctors: Doctor[];
  onClose: () => void;
  onCreated: () => void;
}

export function CreateAppointmentModal({ isOpen, doctors, onClose, onCreated }: Props) {
  const initial = nextQuarter();
  const [patientId, setPatientId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [duration, setDuration] = useState(30);
  const [serviceId, setServiceId] = useState("");
  const [services, setServices] = useState<DentalService[]>([]);
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const start = nextQuarter();
    setDate(start.date);
    setTime(start.time);
    setDoctorId("");
    setPatientId("");
    setServiceId("");
    setReason("");
    setError(null);
    dentalServiceApi
      .getActiveServices()
      .then(setServices)
      .catch(() => setError("Không tải được danh mục dịch vụ."));
  }, [isOpen]);

  const selectedService = services.find((service) => service.id === serviceId);

  const handleServiceChange = (value: string) => {
    setServiceId(value);
    const minutes = services.find((service) => service.id === value)?.estimatedDurationMinutes;
    if (minutes && DURATIONS.includes(minutes)) setDuration(minutes);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!patientId || !doctorId || !serviceId || !date || !time) {
      setError("Vui lòng chọn bệnh nhân, bác sĩ, dịch vụ và thời gian.");
      return;
    }
    if (!selectedService) {
      setError("Dịch vụ đã chọn không còn hiệu lực.");
      return;
    }

    const startsAt = new Date(`${date}T${time}:00`);
    if (Number.isNaN(startsAt.getTime())) {
      setError("Thời gian bắt đầu không hợp lệ.");
      return;
    }
    const endsAt = new Date(startsAt.getTime() + duration * 60_000);

    setIsSubmitting(true);
    try {
      await appointmentService.create({
        patientId,
        doctorId,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        reason: reason.trim() || null,
        plannedServices: [
          {
            serviceId: selectedService.id,
            serviceName: selectedService.name,
            unitPrice: selectedService.unitPrice,
            toothNumber: null,
          },
        ],
      });
      onCreated();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Không thể tạo lịch hẹn.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const fieldClass =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand disabled:opacity-50";
  const labelClass = "block text-sm font-medium text-slate-700 mb-1";

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title="Đặt lịch hẹn mới"
      description="Chọn bệnh nhân, bác sĩ, dịch vụ và khung giờ khám."
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            form="create-appointment-form"
            disabled={isSubmitting || services.length === 0}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-50"
          >
            {isSubmitting ? "Đang lưu..." : "Đặt lịch"}
          </button>
        </>
      }
    >
      <form id="create-appointment-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="appointment-patient" className={labelClass}>
            Bệnh nhân <span className="text-red-600">*</span>
          </label>
          <SearchableSelect<PatientListItem>
            value={patientId}
            onChange={setPatientId}
            placeholder="Tìm theo tên, mã hoặc số điện thoại..."
            minSearchLength={1}
            debounceMs={300}
            maxResults={20}
            searchFn={async (query) => {
              const result = await patientService.getPatients({ page: 1, pageSize: 20, search: query });
              return result.items.map(patientOption);
            }}
            getOptionLabel={(option) => option.label}
            getOptionKey={(option) => option.value}
          />
        </div>

        <div>
          <label htmlFor="appointment-doctor" className={labelClass}>
            Bác sĩ <span className="text-red-600">*</span>
          </label>
          <select
            id="appointment-doctor"
            value={doctorId}
            onChange={(event) => setDoctorId(event.target.value)}
            className={fieldClass}
            required
          >
            <option value="">-- Chọn bác sĩ --</option>
            {doctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.doctorName || doctor.medicalLicenseNumber || `Bác sĩ ${doctor.id.slice(0, 6)}`}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="appointment-date" className={labelClass}>
              Ngày <span className="text-red-600">*</span>
            </label>
            <input
              id="appointment-date"
              type="date"
              min={new Date().toISOString().slice(0, 10)}
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className={fieldClass}
              required
            />
          </div>
          <div>
            <label htmlFor="appointment-time" className={labelClass}>
              Giờ bắt đầu <span className="text-red-600">*</span>
            </label>
            <input
              id="appointment-time"
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className={fieldClass}
              required
            />
          </div>
          <div>
            <label htmlFor="appointment-duration" className={labelClass}>
              Thời lượng
            </label>
            <select
              id="appointment-duration"
              value={duration}
              onChange={(event) => setDuration(Number(event.target.value))}
              className={fieldClass}
            >
              {DURATIONS.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} phút
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="appointment-service" className={labelClass}>
            Dịch vụ dự kiến <span className="text-red-600">*</span>
          </label>
          <select
            id="appointment-service"
            value={serviceId}
            onChange={(event) => handleServiceChange(event.target.value)}
            className={fieldClass}
            required
          >
            <option value="">-- Chọn dịch vụ --</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name} — {service.unitPrice.toLocaleString("vi-VN")} đ
              </option>
            ))}
          </select>
          {services.length === 0 && (
            <p className="mt-1 text-xs text-amber-700">
              Chưa có dịch vụ đang hoạt động. Vào &quot;Danh mục dịch vụ&quot; để thêm trước khi đặt lịch.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="appointment-reason" className={labelClass}>
            Lý do khám
          </label>
          <textarea
            id="appointment-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            maxLength={500}
            className={fieldClass}
            placeholder="Ví dụ: đau răng hàm dưới bên phải..."
          />
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
      </form>
    </Drawer>
  );
}
