"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { addDays, startOfWeek } from "date-fns";
import { Plus } from "lucide-react";
import { AppointmentCalendar } from "./AppointmentCalendar";
import { AppointmentDetailModal } from "./AppointmentDetailModal";
import { CreateAppointmentModal } from "./CreateAppointmentModal";
import { appointmentService } from "@/services/appointment-service";
import { doctorService } from "@/services/doctor-service";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/components/ui/toast";
import type { AppointmentListItem } from "@/types/appointment";
import type { Doctor } from "@/types/doctor";

export function AppointmentsView() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const [appointments, setAppointments] = useState<AppointmentListItem[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("");
  const [selectedAppointment, setSelectedAppointment] = useState<AppointmentListItem | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const canCreate = hasPermission("appointments.create");

  // Load doctors for filter dropdown
  useEffect(() => {
    doctorService
      .getDoctors({ pageSize: 50 })
      .then((res) => setDoctors(res.items))
      .catch(() => {});
  }, []);

  // Keep current date range so we can re-fetch after reschedule
  const rangeRef = useRef<{ from: Date; to: Date } | null>(null);

  const fetchAppointments = useCallback(
    async (from: Date, to: Date, doctorId?: string) => {
      setError(null);
      try {
        const data = await appointmentService.getByDateRange(from, to, doctorId || undefined);
        setAppointments(data);
      } catch (err) {
        console.error("Failed to fetch appointments", err);
        setError("Không thể tải danh sách lịch hẹn. Vui lòng thử lại.");
        setAppointments([]);
      }
    },
    []
  );

  // Initial load: react-big-calendar does not always emit onRangeChange on mount,
  // so seed the visible week ourselves.
  useEffect(() => {
    if (rangeRef.current) return;
    const from = startOfWeek(new Date(), { weekStartsOn: 1 });
    const to = addDays(from, 7);
    rangeRef.current = { from, to };
    startTransition(() => {
      void fetchAppointments(from, to, selectedDoctorId);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Called by FullCalendar whenever the visible date range changes (view switch / nav)
  const handleDateRangeChange = useCallback(
    (from: Date, to: Date) => {
      rangeRef.current = { from, to };
      startTransition(() => {
        void fetchAppointments(from, to, selectedDoctorId);
      });
    },
    [fetchAppointments, selectedDoctorId]
  );

  // Re-fetch when doctor filter changes
  useEffect(() => {
    if (!rangeRef.current) return;
    const { from, to } = rangeRef.current;
    startTransition(() => {
      void fetchAppointments(from, to, selectedDoctorId);
    });
  }, [selectedDoctorId, fetchAppointments]);

  // Called when user drops an event – reschedule via API, return false to revert
  const handleEventDrop = useCallback(
    async (id: string, startsAt: Date, endsAt: Date | null): Promise<boolean> => {
      if (!hasPermission("appointments.update")) {
        showToast("Bạn chưa có quyền đổi lịch hẹn.", "error");
        return false;
      }
      try {
        await appointmentService.reschedule(id, {
          startsAt: startsAt.toISOString(),
          endsAt: endsAt?.toISOString() ?? null,
        });
        showToast("Đã cập nhật lại giờ hẹn khám thành công.", "success");
        // Refresh from server
        if (rangeRef.current) {
          void fetchAppointments(rangeRef.current.from, rangeRef.current.to, selectedDoctorId);
        }
        return true;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Không thể đổi lịch hẹn do trùng lịch hoặc lỗi máy chủ.";
        showToast(msg, "error");
        return false; // triggers revert in AppointmentCalendar
      }
    },
    [fetchAppointments, selectedDoctorId, showToast, hasPermission]
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Page header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Lịch hẹn</h1>
          <p className="text-sm text-slate-500">
            Quản lý lịch khám, bác sĩ, dịch vụ dự kiến và trạng thái tiếp đón.
          </p>
        </div>

        {/* Doctor filter */}
        <div className="flex flex-wrap items-center gap-2">
          {canCreate && (
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-brand-hover"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Đặt lịch
            </button>
          )}
          <label htmlFor="doctor-filter" className="shrink-0 whitespace-nowrap text-sm font-medium text-slate-600">
            Bác sĩ:
          </label>
          <select
            id="doctor-filter"
            value={selectedDoctorId}
            onChange={(e) => setSelectedDoctorId(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 shadow-sm focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand sm:flex-none"
          >
            <option value="">Tất cả bác sĩ</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.doctorName || d.medicalLicenseNumber || `Bác sĩ ${d.id.slice(0, 6)}`}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Loading / error banners */}
      {isPending && (
        <div className="flex items-center gap-2 rounded-lg bg-blue-50 px-4 py-2 text-sm text-blue-700">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
          Đang tải lịch hẹn…
        </div>
      )}
      {error && (
        <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Calendar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <AppointmentCalendar
          appointments={appointments}
          onDateRangeChange={handleDateRangeChange}
          onEventDrop={handleEventDrop}
          onEventClick={setSelectedAppointment}
        />
      </div>

      {/* Detail modal */}
      {selectedAppointment && (
        <AppointmentDetailModal
          appointment={selectedAppointment}
          onClose={() => setSelectedAppointment(null)}
          onChanged={() => {
            if (rangeRef.current) {
              void fetchAppointments(rangeRef.current.from, rangeRef.current.to, selectedDoctorId);
            }
          }}
        />
      )}

      {/* Create modal */}
      <CreateAppointmentModal
        isOpen={isCreateOpen}
        doctors={doctors}
        onClose={() => setIsCreateOpen(false)}
        onCreated={() => {
          showToast("Đã đặt lịch hẹn thành công.", "success");
          if (rangeRef.current) {
            void fetchAppointments(rangeRef.current.from, rangeRef.current.to, selectedDoctorId);
          }
        }}
      />
    </div>
  );
}
