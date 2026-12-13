import { apiClient } from "@/lib/api-client";

export interface PrescriptionCatalogItem {
  id: string;
  code: string;
  name: string;
  unit: string;
}

export interface PrescriptionLine {
  inventoryItemId: string | null;
  name: string;
  unit: string;
  quantity: number;
  dosage: string;
  instructions?: string;
}

export interface PrescriptionInput {
  appointmentId: string | null;
  diagnosis: string;
  notes?: string;
  lines: PrescriptionLine[];
}

export interface Prescription extends PrescriptionInput {
  id: string;
  code: string;
  patientId: string;
  patientName?: string;
  patientCode?: string;
  doctorName?: string;
  ownsPrescription: boolean;
  status: "Draft" | "Issued" | "Cancelled" | "Dispensed";
  createdAt: string;
  issuedAt?: string;
  dispensedAt?: string;
}

export type PrescriptionAction = "issue" | "cancel" | "dispense";

function patientPrescriptions(patientId: string) {
  return `/api/v1/patients/${patientId}/prescriptions`;
}

export const prescriptionService = {
  list: (patientId: string, page: number, signal: AbortSignal) =>
    apiClient.get<{ items: Prescription[]; totalCount: number; canPrescribe: boolean }>(
      `${patientPrescriptions(patientId)}?page=${page}&pageSize=10`, { signal }
    ),
  listAll: (params: { page?: number; pageSize?: number; patientId?: string; doctorId?: string; status?: string }, signal: AbortSignal) => {
    const searchParams = new URLSearchParams();
    if (params.page) searchParams.set("page", String(params.page));
    if (params.pageSize) searchParams.set("pageSize", String(params.pageSize));
    if (params.patientId) searchParams.set("patientId", params.patientId);
    if (params.doctorId) searchParams.set("doctorId", params.doctorId);
    if (params.status) searchParams.set("status", params.status);
    return apiClient.get<{ items: Prescription[]; totalCount: number; canPrescribe: boolean }>(
      `/api/v1/prescriptions?${searchParams}`, { signal }
    );
  },
  catalog: (search: string, signal: AbortSignal) =>
    apiClient.get<PrescriptionCatalogItem[]>(
      `/api/v1/prescriptions/catalog?${new URLSearchParams({ search })}`, { signal }
    ),
  create: (patientId: string, input: PrescriptionInput) =>
    apiClient.post<{ id: string }, PrescriptionInput>(patientPrescriptions(patientId), input),
  update: (patientId: string, id: string, input: PrescriptionInput) =>
    apiClient.put<void, PrescriptionInput>(`${patientPrescriptions(patientId)}/${id}`, input),
  action: (patientId: string, id: string, action: PrescriptionAction) =>
    apiClient.post<void, never>(`${patientPrescriptions(patientId)}/${id}/${action}`)
};
