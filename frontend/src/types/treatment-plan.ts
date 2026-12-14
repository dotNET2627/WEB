import type { TreatmentStep } from "./treatment-step";

export type TreatmentPlanStatus = "InProgress" | "Completed" | "Paused" | "Cancelled";

export interface TreatmentPlan {
  id: string;
  patientId: string;
  clinicId: string;
  doctorId?: string | null;
  doctorName?: string | null;
  assistantName?: string | null;
  name: string;
  estimatedCost: number;
  startDate: string;
  endDate?: string | null;
  status: TreatmentPlanStatus;
  notes?: string | null;
  totalOriginalCost?: number;
  discountPromoId?: string | null;
  promotionCode?: string | null;
  discountAmount?: number;
  finalAmount?: number;
  patientSignatureBase64?: string | null;
  patientSignedAt?: string | null;
  doctorSignatureBase64?: string | null;
  doctorSignedAt?: string | null;
  consentNotes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TreatmentPlanFinancialSummary {
  treatmentPlanId: string;
  planName: string;
  estimatedCost: number;
  totalOriginalCost: number;
  discountPromoId?: string | null;
  promotionCode?: string | null;
  discountAmount: number;
  finalAmount: number;
  steps: TreatmentStep[];
}

export interface ApplyPromotionRequest {
  promoCode: string;
}

export interface SignTreatmentPlanRequest {
  patientSignatureBase64?: string | null;
  doctorSignatureBase64?: string | null;
  consentNotes?: string | null;
}

export interface CreateTreatmentPlanRequest {
  name: string;
  assistantName?: string;
  estimatedCost: number;
  startDate: string;
  endDate?: string | null;
  doctorId?: string | null;
  notes?: string | null;
}
