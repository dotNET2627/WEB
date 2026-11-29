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
  clinicId: string;
  clinicName: string;
  destinationClinicId?: string | null;
  destinationClinicName?: string | null;
  supplierName?: string | null;
  externalReference?: string | null;
  kind: StockDocumentKind;
  issuePurpose?: StockIssuePurpose | null;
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
  supplierId?: string;
  externalReference: string;
  lines: Array<{ itemId: string; batchNumber: string; expirationDate: string; quantity: number; unitCost: number }>;
}

export interface CountRequest extends BaseRequest {
  lines: Array<{ batchId: string; expectedQuantity: number; countedQuantity: number }>;
}

export interface TransferRequest extends BaseRequest {
  destinationClinicId: string;
  lines: Array<{ itemId: string; quantity: number }>;
}

export interface IssueRequest extends BaseRequest {
  purpose: StockIssuePurpose;
  lines: Array<{ itemId: string; quantity: number; batchId?: string }>;
}

const root = "/api/v1/inventory";

export const stockDocumentsService = {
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
  count: (request: CountRequest) => apiClient.post<StockPosting, CountRequest>(`${root}/documents/counts`, request),
  issue: (request: IssueRequest) => apiClient.post<StockPosting, IssueRequest>(`${root}/documents/issues`, request),
  transfer: (request: TransferRequest) => apiClient.post<StockPosting, TransferRequest>(`${root}/documents/transfers`, request),
  close: (id: string, action: "receive" | "cancel", reason: string) =>
    apiClient.post<StockPosting, { reason: string }>(`${root}/documents/${id}/${action}`, { reason })
};
