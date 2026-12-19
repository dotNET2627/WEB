import { apiClient } from "@/lib/api-client";

export interface MedicineInput {
  name: string;
  category: string;
  unit: string;
  route: string;
  instructions: string;
  descriptionHtml: string;
}

export interface Medicine extends MedicineInput {
  id: string;
  createdAt: string;
}

export interface MedicineImportError {
  row: number;
  code: string | null;
  message: string;
}

export interface MedicineImportResult {
  totalRows: number;
  imported: number;
  updated: number;
  skipped: number;
  errors: MedicineImportError[];
}

const medicines = "/api/v1/prescriptions/medicines";
export const medicineService = {
  list: (signal: AbortSignal) => apiClient.get<Medicine[]>(medicines, { signal }),
  save: (input: MedicineInput, id?: string) => id
    ? apiClient.put<Medicine, MedicineInput>(`${medicines}/${id}`, input)
    : apiClient.post<Medicine, MedicineInput>(medicines, input),
  downloadTemplate: () => apiClient.getBlob(`${medicines}/template`),
  exportExcel: () => apiClient.getBlob(`${medicines}/export`),
  importExcel: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return apiClient.post<MedicineImportResult, FormData>(`${medicines}/import`, form);
  },
};

export interface PrescriptionCatalogItem {
  id: string;
  code: string;
  name: string;
  unit: string;
  route?: string | null;
}

export type Directions = { route: string; perDay: string; perDose: string; duration: string };

export interface PrescriptionLine {
  inventoryItemId: string | null;
  name: string;
  unit: string;
  quantity: number;
  dosage: string;
  directions?: Directions | null;
  instructions?: string;
}

export interface PrescriptionInput {
  requestId?: string;
  header?: { requestedDoctorId: string | null; date: string; printDate: string } | null;
  appointmentId: string | null;
  treatmentProgressId?: string | null;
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
  doctorId?: string | null;
  requestedDoctorName?: string | null;
  ownsPrescription: boolean;
  canEditDraft: boolean;
  stockPosted?: boolean;
  status: "Draft" | "Issued" | "Cancelled" | "Dispensed";
  createdAt: string;
  issuedAt?: string;
  dispensedAt?: string;
}

export type PrescriptionAction = "issue" | "cancel" | "dispense" | "post-stock";

function patientPrescriptions(patientId: string) {
  return `/api/v1/patients/${patientId}/prescriptions`;
}

export const prescriptionService = {
  remove: (patientId: string, id: string) =>
    apiClient.delete<void>(`${patientPrescriptions(patientId)}/${id}`),
  async pending(patientId: string, signal: AbortSignal) {
    const orders = new Map<string, Prescription>();
    for (let page = 1; ; page++) {
      const result = await apiClient.get<{ items: Prescription[]; totalCount: number; pageSize: number }>(
        `${patientPrescriptions(patientId)}?page=${page}&pageSize=100`, { signal });
      for (const rx of result.items) {
        if (!rx.stockPosted && (rx.status === "Draft" || rx.status === "Issued") &&
            rx.lines.some(line => line.inventoryItemId)) orders.set(rx.id, rx);
      }
      if (!result.items.length || page * (result.pageSize || 100) >= result.totalCount) break;
    }
    return [...orders.values()];
  },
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
