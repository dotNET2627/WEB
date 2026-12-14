import { apiClient } from "@/lib/api-client";
import type { ClinicReport, DashboardRange, FinancialReportDto } from "@/types/report";

const BASE = "/api/v1/reports";

export const reportService = {
  getDashboard: (range: DashboardRange, signal: AbortSignal) =>
    apiClient.get<ClinicReport>(`${BASE}/dashboard?${new URLSearchParams(range)}`, { signal, cache: "no-store" }),

  getFinancialReport: (params: {
    clinicId: string;
    from?: string;
    to?: string;
    patientId?: string;
  }): Promise<FinancialReportDto> => {
    const q = new URLSearchParams({ clinicId: params.clinicId });
    if (params.from) q.set("from", params.from);
    if (params.to) q.set("to", params.to);
    if (params.patientId) q.set("patientId", params.patientId);
    return apiClient.get(`${BASE}/financial?${q.toString()}`);
  },
};
