import { apiClient } from "@/lib/api-client";
import type {
  TreatmentPlan,
  CreateTreatmentPlanRequest,
  TreatmentPlanFinancialSummary,
  ApplyPromotionRequest,
  SignTreatmentPlanRequest
} from "@/types/treatment-plan";

export const treatmentPlanService = {
  getByPatientId: (patientId: string) =>
    apiClient.get<TreatmentPlan[]>(`/api/v1/patients/${patientId}/treatment-plans`),

  create: (patientId: string, payload: CreateTreatmentPlanRequest) =>
    apiClient.post<{ data: string }, CreateTreatmentPlanRequest>(
      `/api/v1/patients/${patientId}/treatment-plans`,
      payload
    ),

  getFinancialSummary: (planId: string) =>
    apiClient.get<{ data: TreatmentPlanFinancialSummary }>(
      `/api/v1/treatment-plans/${planId}/financial-summary`
    ),

  applyPromo: (planId: string, promoCode: string) =>
    apiClient.post<{ data: TreatmentPlanFinancialSummary }, ApplyPromotionRequest>(
      `/api/v1/treatment-plans/${planId}/apply-promo`,
      { promoCode }
    ),

  removePromo: (planId: string) =>
    apiClient.delete<{ data: TreatmentPlanFinancialSummary }>(
      `/api/v1/treatment-plans/${planId}/remove-promo`
    ),

  sign: (patientId: string, planId: string, payload: SignTreatmentPlanRequest) =>
    apiClient.post<{ data: boolean }, SignTreatmentPlanRequest>(
      `/api/v1/patients/${patientId}/treatment-plans/${planId}/signatures`,
      payload
    ),

  exportPdfUrl: (patientId: string, planId: string) =>
    `/api/v1/patients/${patientId}/treatment-plans/${planId}/export-pdf`
};
