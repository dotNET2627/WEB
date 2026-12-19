import { apiClient } from "@/lib/api-client";
import type { PagedResponse } from "@/types/api";

export interface EmployeeInput {
  fullName: string;
  position: string;
  phone: string | null;
  address: string | null;
  startDate: string | null;
  notes: string | null;
  isActive: boolean;
}

export interface Employee extends EmployeeInput {
  id: string;
}

const base = "/api/v1/clinic/employees";

export const employeeService = {
  list: (params: URLSearchParams, signal: AbortSignal) =>
    apiClient.get<PagedResponse<Employee>>(`${base}?${params}`, { signal }),
  save: (input: EmployeeInput, id?: string) => id
    ? apiClient.put<void, EmployeeInput>(`${base}/${id}`, input)
    : apiClient.post<void, EmployeeInput>(base, input),
};
