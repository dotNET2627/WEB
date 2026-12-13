import { apiClient } from "@/lib/api-client";
import type { AppointmentListItem, AppointmentDetail, PatientAppointmentRecord, RescheduleRequest, TodayAppointment, CreateAppointmentRequest } from "@/types/appointment";
import type { PagedResponse } from "@/types/api";

export const appointmentService = {
  getDoctorWorkspace: (date: string, signal?: AbortSignal) =>
    apiClient.get<TodayAppointment[]>(`/api/v1/appointments/doctor-workspace?date=${date}`, { signal }),

  startDoctorExam: (id: string) =>
    apiClient.patch<void>(`/api/v1/appointments/${id}/start-exam`),

  completeDoctorExam: (id: string) =>
    apiClient.patch<void>(`/api/v1/appointments/${id}/complete`),

  getPatientHistory: (patientId: string, page: number, signal?: AbortSignal) =>
    apiClient.get<PagedResponse<PatientAppointmentRecord>>(
      `/api/v1/patients/${patientId}/appointments?page=${page}`,
      { signal }
    ),

  /** Fetch appointments that overlap with [from, to], optionally filtered by doctor. */
  getByDateRange: (from: Date, to: Date, doctorId?: string) => {
    const params = new URLSearchParams({
      from: from.toISOString(),
      to: to.toISOString(),
    });
    if (doctorId) params.set("doctorId", doctorId);
    return apiClient.get<AppointmentListItem[]>(`/api/v1/appointments?${params}`);
  },

  /** Get full detail of a single appointment. */
  getById: (id: string) =>
    apiClient.get<AppointmentDetail>(`/api/v1/appointments/${id}`),

  /** Reschedule an appointment (drag & drop or form). */
  reschedule: (id: string, body: RescheduleRequest) =>
    apiClient.put<void, RescheduleRequest>(`/api/v1/appointments/${id}`, body),

  /** Create a new appointment. */
  create: (body: CreateAppointmentRequest) =>
    apiClient.post<{ id: string; message: string }, CreateAppointmentRequest>(`/api/v1/appointments`, body),
};
