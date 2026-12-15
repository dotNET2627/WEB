import { apiClient } from "@/lib/api-client";
import type {
  ClinicReport,
  DashboardRange,
  DoctorRevenueReportDto,
  FinancialDashboardDto,
  FinancialDashboardPreset,
  FinancialReportDto,
} from "@/types/report";

const BASE = "/api/v1/reports";

export const reportService = {
  getDashboard: (range: DashboardRange, signal: AbortSignal) =>
    apiClient.get<ClinicReport>(`${BASE}/dashboard?${new URLSearchParams(range)}`, { signal, cache: "no-store" }),

  getFinancialReport: (
    params: {
      clinicId: string;
      from?: string;
      to?: string;
      patientId?: string;
    },
    signal?: AbortSignal
  ): Promise<FinancialReportDto> => {
    const q = new URLSearchParams({ clinicId: params.clinicId });
    if (params.from) q.set("from", params.from);
    if (params.to) q.set("to", params.to);
    if (params.patientId) q.set("patientId", params.patientId);
    return apiClient.get(`${BASE}/financial?${q.toString()}`, { signal });
  },

  getFinancialDashboard: (
    params: {
      preset: FinancialDashboardPreset;
      from?: string;
      to?: string;
    },
    signal?: AbortSignal
  ): Promise<FinancialDashboardDto> => {
    const q = new URLSearchParams({ preset: params.preset });
    if (params.from) q.set("from", params.from);
    if (params.to) q.set("to", params.to);
    return apiClient.get(`${BASE}/financial-dashboard?${q.toString()}`, {
      signal,
      cache: "no-store",
    });
  },

  getDoctorRevenue: (
    params: {
      preset: FinancialDashboardPreset;
      from?: string;
      to?: string;
      doctorId?: string;
    },
    signal?: AbortSignal
  ): Promise<DoctorRevenueReportDto> => {
    const q = new URLSearchParams({ preset: params.preset });
    if (params.from) q.set("from", params.from);
    if (params.to) q.set("to", params.to);
    if (params.doctorId) q.set("doctorId", params.doctorId);
    return apiClient.get(`${BASE}/doctor-revenue?${q.toString()}`, {
      signal,
      cache: "no-store",
    });
  },
};
