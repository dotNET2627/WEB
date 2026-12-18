import { apiClient } from "@/lib/api-client";
import type { PaymentMethod } from "@/types/invoice";

export interface FinanceLine {
  key: string;
  serviceId?: string | null;
  description: string;
  tooth?: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
  paid: number;
  doctor?: string | null;
  note?: string | null;
  doctorId?: string | null;
  paidConfirmed: boolean;
}
export interface FinanceGroup {
  title: string;
  date: string;
  invoiceId: string | null;
  estimated: boolean;
  lines: FinanceLine[];
}
export type Choice = FinanceLine & { group: string; needsInvoice: boolean };
export type Allocation = {
  key: string;
  amount: number;
  note?: string | null;
  doctorId?: string | null;
  doctorName?: string | null;
  catalogPrice?: number;
};
interface Payment {
  amount: number;
  method: PaymentMethod;
  source?: string | null;
  note?: string | null;
  items: Allocation[];
}
export interface Receipt extends Payment {
  id: string;
  version: string;
  lockedReason?: string | null;
  paidAt: string;
  collector?: string | null;
  hasImage: boolean;
  unallocatedAmount?: number;
  suggestedItems?: Allocation[] | null;
}
export interface FinanceView {
  groups: FinanceGroup[];
  receipts: Receipt[];
  reconcileTransfer: boolean;
}
type CreateReceipt = Payment & { date: string; requestId: string; image?: string };
type EditReceipt = Payment & { date: string; image?: string; removeImage?: boolean; unallocate?: boolean };

const base = (patient: string) => "/api/v1/invoices/patient/" + patient + "/finance";
const receiptUrl = (patient: string, receipt: Receipt) =>
  base(patient) + "/receipts/" + receipt.id + "?version=" + encodeURIComponent(receipt.version);
export const financeService = {
  read: (patient: string) => apiClient.get<FinanceView>(base(patient)),
  apply: (patient: string, keys: string[]) =>
    apiClient.post<void, { keys: string[] }>(base(patient) + "/apply", { keys }),
  collect: (patient: string, body: CreateReceipt) =>
    apiClient.post<{ id: string }, CreateReceipt>(base(patient) + "/receipts", body),
  edit: (patient: string, receipt: Receipt, body: EditReceipt) =>
    apiClient.put<void, EditReceipt>(receiptUrl(patient, receipt), body),
  remove: (patient: string, receipt: Receipt) =>
    apiClient.delete<void>(receiptUrl(patient, receipt)),
  image: (patient: string, receipt: string) =>
    apiClient.getBlob(base(patient) + "/receipts/" + receipt + "/image"),
};

export const balance = (line: FinanceLine) => Math.round((line.total - line.paid) * 100) / 100;
