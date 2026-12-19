import { apiClient } from "@/lib/api-client";
import type {
  CreateExpenseRequest,
  ExpenseCategory,
  ExpenseDto,
  ExpensePaymentStatus,
  ExpenseSourceType,
  ExpenseStatus,
  UpdateExpenseRequest,
} from "@/types/expense";

const BASE = "/api/v1/expenses";

export interface ListExpensesParams {
  from?: string;
  to?: string;
  category?: ExpenseCategory | "";
  status?: ExpenseStatus | "";
  paymentStatus?: ExpensePaymentStatus | "";
  sourceType?: ExpenseSourceType | "";
  search?: string;
}

export const expenseService = {
  list: (params?: ListExpensesParams, signal?: AbortSignal): Promise<ExpenseDto[]> => {
    const query = new URLSearchParams();
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    if (params?.category) query.set("category", params.category);
    if (params?.status) query.set("status", params.status);
    if (params?.paymentStatus) query.set("paymentStatus", params.paymentStatus);
    if (params?.sourceType) query.set("sourceType", params.sourceType);
    if (params?.search?.trim()) query.set("search", params.search.trim());
    const qs = query.toString();
    return apiClient.get<ExpenseDto[]>(`${BASE}${qs ? `?${qs}` : ""}`, { signal });
  },

  getById: (id: string, signal?: AbortSignal): Promise<ExpenseDto> =>
    apiClient.get<ExpenseDto>(`${BASE}/${id}`, { signal }),

  create: (payload: CreateExpenseRequest): Promise<{ id: string }> =>
    apiClient.post<{ id: string }, CreateExpenseRequest>(BASE, payload),

  update: (id: string, payload: UpdateExpenseRequest): Promise<void> =>
    apiClient.put<void, UpdateExpenseRequest>(`${BASE}/${id}`, payload),

  cancel: (id: string): Promise<void> =>
    apiClient.delete<void>(`${BASE}/${id}`),
};
