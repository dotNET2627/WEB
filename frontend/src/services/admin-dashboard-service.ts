import { apiClient } from "@/lib/api-client";

export type AdminAppointmentStatus =
  | "Pending"
  | "Confirmed"
  | "CheckedIn"
  | "InProgress"
  | "Completed"
  | "Cancelled"
  | "NoShow";

export interface AdminOverviewResult {
  from: string;
  to: string;
  updatedAt: string;
  totals: AdminOverviewTotals;
  previousTotals: AdminOverviewPreviousTotals;
  branches: AdminBranchOverview[];
  trend: AdminOverviewTrendPoint[];
}

export interface AdminOverviewTotals {
  totalAppointments: number;
  completedVisits: number;
  cancelledAppointments: number;
  noShowAppointments: number;
  inProgress: number;
  totalCollected: number;
  outstandingAmount: number;
  lowStockItems: number;
  expiringBatches: number;
  activeClinics: number;
  totalClinics: number;
}

export interface AdminOverviewPreviousTotals {
  totalAppointments: number;
  completedVisits: number;
  cancelledAppointments: number;
  noShowAppointments: number;
  totalCollected: number;
}

export interface AdminBranchOverview {
  clinicId: string;
  clinicName: string;
  isActive: boolean;
  appointments: Record<AdminAppointmentStatus, number>;
  totalAppointments: number;
  completedVisits: number;
  cancelledAppointments: number;
  noShowAppointments: number;
  inProgress: number;
  totalCollected: number;
  outstandingAmount: number;
  lowStockItems: number;
  expiringBatches: number;
}

export interface AdminOverviewTrendPoint {
  dateKey: string;
  appointments: number;
  completedVisits: number;
  cancelledVisits: number;
  noShowVisits: number;
  totalCollected: number;
}

export interface AdminOverviewQuery {
  from?: string;
  to?: string;
  clinicId?: string;
}

export const adminDashboardService = {
  getOverview(
    params: AdminOverviewQuery = {},
    signal?: AbortSignal
  ): Promise<AdminOverviewResult> {
    const query = new URLSearchParams();
    if (params.from) query.set("from", params.from);
    if (params.to) query.set("to", params.to);
    if (params.clinicId) query.set("clinicId", params.clinicId);
    const qs = query.toString();
    return apiClient.get<AdminOverviewResult>(
      `/api/v1/admin/dashboard/overview${qs ? `?${qs}` : ""}`,
      { signal }
    );
  }
};
