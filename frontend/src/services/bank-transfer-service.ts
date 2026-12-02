import { apiClient } from "@/lib/api-client";
import type { PagedResponse } from "@/types/api";

export type BankTransferStatus = "NeedsReview" | "Manual" | "Applied" | "Matched";

export interface BankTransferReceipt {
  id: string;
  reference: string;
  amount: number;
  memo: string | null;
  bankPaidAt: string | null;
  updatedAt: string;
  status: BankTransferStatus;
  reviewReason: string | null;
  invoiceId: string | null;
  paymentId: string | null;
}

const base = "/api/v1/invoices/bank-transfers";
export const bankTransferService = {
  list(page: number, status: BankTransferStatus | "", signal: AbortSignal) {
    const query = new URLSearchParams({ page: String(page) });
    if (status) query.set("status", status);
    return apiClient.get<PagedResponse<BankTransferReceipt> & { enabled: boolean }>(`${base}?${query}`, { signal });
  },
  resolve(id: string, body: { invoiceId: string; existingPaymentId: string | null; reason: string }) {
    return apiClient.post<BankTransferReceipt, typeof body>(`${base}/${id}/resolve`, body);
  }
};
