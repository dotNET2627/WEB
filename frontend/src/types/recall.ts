export type FollowUpRecallStatus = "Pending" | "Called" | "Booked" | "Cancelled";

export interface FollowUpRecall {
  id: string;
  clinicId: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone?: string | null;
  doctorId?: string | null;
  treatmentPlanId: string;
  treatmentStepId: string;
  procedureName: string;
  completedAt: string;
  dueDate: string;
  intervalDays: number;
  status: FollowUpRecallStatus;
  callNotes?: string | null;
  lastCalledAt?: string | null;
  bookedAppointmentId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateFollowUpRecallStatusRequest {
  status: FollowUpRecallStatus;
  callNotes?: string | null;
  bookedAppointmentId?: string | null;
}
