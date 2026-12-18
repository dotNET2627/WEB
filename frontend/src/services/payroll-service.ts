import { apiClient } from "@/lib/api-client";
import type { PagedResponse } from "@/types/api";

export interface PayrollAssignment {
  roleId: string;
  clinicId: string | null;
}

export interface PayrollStaffRow {
  userId: string;
  fullName: string;
  email: string;
  isActive: boolean;
  isSystemAccount: boolean;
  assignments: PayrollAssignment[];
  baseSalary: number | null;
  totalBonus: number;
}

export interface PayrollBonusRow {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  amount: number;
  reason: string;
  awardedAt: string;
  createdAt: string;
}

export interface PayrollBonusInput {
  amount: number;
  reason: string;
  awardedAt: string;
}

const base = "/api/v1/admin/payroll";
const adminAuth = (password: string): RequestInit => ({ headers: { "X-Admin-Password": password } });

export const payrollService = {
  listSalaries: (params: URLSearchParams, signal: AbortSignal) =>
    apiClient.get<PagedResponse<PayrollStaffRow>>(`${base}/salaries?${params}`, { signal }),
  setSalary: (userId: string, baseSalary: number, reason: string, password: string) =>
    apiClient.put<void, { baseSalary: number; reason: string }>(
      `${base}/salaries/${userId}`,
      { baseSalary, reason },
      adminAuth(password)
    ),
  listBonuses: (params: URLSearchParams, signal: AbortSignal) =>
    apiClient.get<PagedResponse<PayrollBonusRow>>(`${base}/bonuses?${params}`, { signal }),
  createBonus: (data: PayrollBonusInput & { userId: string }, password: string) =>
    apiClient.post<{ id: string }, PayrollBonusInput & { userId: string }>(`${base}/bonuses`, data, adminAuth(password)),
  updateBonus: (id: string, data: PayrollBonusInput, password: string) =>
    apiClient.put<void, PayrollBonusInput>(`${base}/bonuses/${id}`, data, adminAuth(password)),
  deleteBonus: (id: string, reason: string, password: string) =>
    apiClient.delete<void, { reason: string }>(`${base}/bonuses/${id}`, { reason }, adminAuth(password))
};
