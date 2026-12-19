import { apiClient } from "@/lib/api-client";
import type { PagedResponse } from "@/types/api";

export type StockDocumentKind = "Receipt" | "Count" | "Transfer" | "Issue";
export type StockIssuePurpose = "Procedure" | "Disposal";
export type StockDocumentStatus = "Posted" | "InTransit" | "Received" | "Cancelled";

export interface SupplierInput {
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  note?: string | null;
  isActive: boolean;
}

export interface Supplier extends SupplierInput {
  id: string;
  clinicId: string;
}

export interface TransferDestination {
  id: string;
  name: string;
}

export interface StockPostingLine {
  isMedicine?: boolean | null;
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  batchId: string;
  batchNumber: string;
  expirationDate: string;
  quantity: number;
  unitCost: number;
  previousQuantity?: number | null;
  destinationBatchId?: string | null;
}

export interface StockPosting {
  id: string;
  number: string;
  postingDate?: string | null;
  paid?: boolean | null;
  imageDataUrl?: string | null;
  patientId?: string | null;
  patientName?: string | null;
  clinicId: string;
  clinicName: string;
  destinationClinicId?: string | null;
  destinationClinicName?: string | null;
  supplierName?: string | null;
  externalReference?: string | null;
  kind: StockDocumentKind;
  issuePurpose?: StockIssuePurpose | "Prescription" | null;
  status: StockDocumentStatus;
  note?: string | null;
  createdAt: string;
  createdBy: string;
  closedAt?: string | null;
  closedBy?: string | null;
  closeReason?: string | null;
  lines: StockPostingLine[];
}

interface BaseRequest {
  requestId: string;
  note: string;
}

export interface ReceiptRequest extends BaseRequest {
  postingDate?: string;
  paid?: boolean;
  imageDataUrl?: string;
  supplierId?: string;
  externalReference: string;
  lines: Array<{ itemId: string; batchNumber: string; expirationDate: string; quantity: number; unitCost: number }>;
}

export interface UpdateReceiptRequest {
  supplierId?: string | null;
  externalReference?: string | null;
  note?: string | null;
  postingDate?: string | null;
  paid?: boolean | null;
  lines?: Array<{ batchId: string; quantity: number; unitCost: number }>;
}

export interface CountRequest extends BaseRequest {
  lines: Array<{ batchId: string; expectedQuantity: number; countedQuantity: number }>;
}

export interface TransferRequest extends BaseRequest {
  destinationClinicId: string;
  lines: Array<{ itemId: string; quantity: number }>;
}

export interface MaterialLot {
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  batchId: string;
  batchNumber: string;
  available: number;
  unitCost: number;
  expirationDate: string;
  receivedDate: string;
}

export interface IssueRequest extends BaseRequest {
  imageDataUrl?: string;
  postingDate?: string;
  externalReference?: string;
  patientId?: string;
  purpose: StockIssuePurpose;
  lines: Array<{ itemId: string; quantity: number; batchId?: string; prescriptionId?: string }>;
}

const root = "/api/v1/inventory";

export interface StockBalance {
  itemId: string;
  imported: number;
  exported: number;
  disposed: number;
  remaining: number;
}

export interface StockDocumentImportError {
  row: number;
  group: string | null;
  message: string;
}

export interface StockDocumentImportResult {
  totalRows: number;
  totalGroups: number;
  imported: number;
  skipped: number;
  errors: StockDocumentImportError[];
}

export const stockDocumentsService = {
  balances: (from: string, to: string, signal: AbortSignal) => {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    return apiClient.get<StockBalance[]>(`${root}/documents/balances?${params}`, { signal });
  },
  quantities: (signal: AbortSignal) =>
    apiClient.get<Record<string, number>>(`${root}/documents/batch-quantities`, { signal }),
  get: (id: string, signal: AbortSignal) => apiClient.get<StockPosting>(`${root}/documents/${id}`, { signal }),
  materialLots: (signal: AbortSignal, medicines = false) =>
    apiClient.get<MaterialLot[]>(`${root}/documents/material-lots${medicines ? "?medicines=true" : ""}`, { signal }),
  async all(kind: "Receipt" | "Issue", signal: AbortSignal, patientId?: string) {
    const docs = new Map<string, StockPosting>();
    for (let page = 1; ; page++) {
      const result = await apiClient.get<PagedResponse<StockPosting>>(
        `${root}/documents?kind=${kind}&page=${page}&pageSize=100${patientId ? `&patientId=${encodeURIComponent(patientId)}` : ""}`, { signal });
      for (const doc of result.items) docs.set(doc.id, doc);
      if (!result.items.length || page * result.pageSize >= result.totalCount) break;
    }
    return Array.from(docs.values());
  },
  list: (kind: StockDocumentKind | "", page: number, signal: AbortSignal) =>
    apiClient.get<PagedResponse<StockPosting>>(`${root}/documents?${new URLSearchParams({ kind, page: String(page) })}`, { signal }),
  suppliers: (search: string, page: number, activeOnly: boolean, signal: AbortSignal) =>
    apiClient.get<PagedResponse<Supplier>>(`${root}/suppliers?${new URLSearchParams({
      search, page: String(page), pageSize: activeOnly ? "100" : "20", activeOnly: String(activeOnly)
    })}`, { signal }),
  saveSupplier: (id: string | undefined, input: SupplierInput) => id
    ? apiClient.put<Supplier, SupplierInput>(`${root}/suppliers/${id}`, input)
    : apiClient.post<Supplier, SupplierInput>(`${root}/suppliers`, input),
  destinations: (signal: AbortSignal) => apiClient.get<TransferDestination[]>(`${root}/documents/transfer-destinations`, { signal }),
  receipt: (request: ReceiptRequest) => apiClient.post<StockPosting, ReceiptRequest>(`${root}/documents/receipts`, request),
  updateReceipt: (id: string, request: UpdateReceiptRequest) =>
    apiClient.put<StockPosting, UpdateReceiptRequest>(`${root}/documents/receipts/${id}`, request),
  cancelReceipt: (id: string, reason: string) =>
    apiClient.post<StockPosting, { reason: string }>(`${root}/documents/receipts/${id}/cancel`, { reason }),
  count: (request: CountRequest) => apiClient.post<StockPosting, CountRequest>(`${root}/documents/counts`, request),
  issue: (request: IssueRequest) => apiClient.post<StockPosting, IssueRequest>(`${root}/documents/issues`, request),
  transfer: (request: TransferRequest) => apiClient.post<StockPosting, TransferRequest>(`${root}/documents/transfers`, request),
  close: (id: string, action: "receive" | "cancel", reason: string) =>
    apiClient.post<StockPosting, { reason: string }>(`${root}/documents/${id}/${action}`, { reason }),
  documentTemplate: (kind: "Receipt" | "Issue") =>
    apiClient.getBlob(`${root}/documents/${kind === "Receipt" ? "receipts" : "issues"}/template`),
  importDocuments: (kind: "Receipt" | "Issue", file: File) => {
    const form = new FormData();
    form.append("file", file);
    return apiClient.post<StockDocumentImportResult, FormData>(
      `${root}/documents/${kind === "Receipt" ? "receipts" : "issues"}/import`,
      form
    );
  },
  exportDocuments: (kind: "Receipt" | "Issue", from?: string, to?: string) => {
    const params = new URLSearchParams({ kind });
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    return apiClient.getBlob(`${root}/documents/export?${params}`);
  }
};
