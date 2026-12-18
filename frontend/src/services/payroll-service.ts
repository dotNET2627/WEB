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
  salaryEffectiveFrom: string | null;
  totalBonus: number;
}

export interface StaffSalaryHistoryEntry {
  id: string;
  baseSalary: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  note: string | null;
  createdAt: string;
}

export interface SalaryInput {
  baseSalary: number;
  effectiveFrom: string;
  note: string | null;
  reason: string;
}

export type BonusCategory = "overtime" | "performance" | "holiday" | "other";
export type BonusStatus = "pending" | "approved" | "paid" | "void";
export type PayrollPeriodStatus = "draft" | "locked" | "paid";

export interface PayrollBonusRow {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  period: string;
  amount: number;
  category: BonusCategory;
  reason: string;
  awardedAt: string;
  status: BonusStatus;
  createdAt: string;
  approvedAt: string | null;
  paidAt: string | null;
  voidReason: string | null;
}

export interface PayrollBonusInput {
  amount: number;
  category: BonusCategory;
  reason: string;
  period: string;
  awardedAt: string;
}

export interface PayrollItemBonus {
  bonusId: string;
  amount: number;
  category: BonusCategory;
  reason: string;
  awardedAt: string;
}

export interface PayrollPeriodItem {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  baseSalary: number;
  totalBonus: number;
  netPay: number;
  bonuses: PayrollItemBonus[];
  computedAt: string;
}

export interface PayrollPeriod {
  period: string;
  status: PayrollPeriodStatus;
  totalSalary: number;
  totalBonus: number;
  totalNetPay: number;
  itemCount: number;
  generatedAt: string | null;
  lockedAt: string | null;
  paidAt: string | null;
  items: PayrollPeriodItem[];
}

const base = "/api/v1/admin/payroll";
const adminAuth = (password: string): RequestInit => ({ headers: { "X-Admin-Password": password } });

export const payrollService = {
  listSalaries: (params: URLSearchParams, signal: AbortSignal) =>
    apiClient.get<PagedResponse<PayrollStaffRow>>(`${base}/salaries?${params}`, { signal }),
  setSalary: (userId: string, data: SalaryInput, password: string) =>
    apiClient.put<void, SalaryInput>(`${base}/salaries/${userId}`, data, adminAuth(password)),
  salaryHistory: (userId: string, signal: AbortSignal) =>
    apiClient.get<StaffSalaryHistoryEntry[]>(`${base}/salaries/${userId}/history`, { signal }),
  listBonuses: (params: URLSearchParams, signal: AbortSignal) =>
    apiClient.get<PagedResponse<PayrollBonusRow>>(`${base}/bonuses?${params}`, { signal }),
  createBonus: (data: PayrollBonusInput & { userId: string }, password: string) =>
    apiClient.post<{ id: string }, PayrollBonusInput & { userId: string }>(`${base}/bonuses`, data, adminAuth(password)),
  updateBonus: (id: string, data: PayrollBonusInput, password: string) =>
    apiClient.put<void, PayrollBonusInput>(`${base}/bonuses/${id}`, data, adminAuth(password)),
  approveBonus: (id: string, reason: string, password: string) =>
    apiClient.post<void, { reason: string }>(`${base}/bonuses/${id}/approve`, { reason }, adminAuth(password)),
  payBonus: (id: string, reason: string, password: string) =>
    apiClient.post<void, { reason: string }>(`${base}/bonuses/${id}/pay`, { reason }, adminAuth(password)),
  voidBonus: (id: string, reason: string, password: string) =>
    apiClient.post<void, { reason: string }>(`${base}/bonuses/${id}/void`, { reason }, adminAuth(password)),
  listPeriods: (params: URLSearchParams, signal: AbortSignal) =>
    apiClient.get<PagedResponse<PayrollPeriod>>(`${base}/periods?${params}`, { signal }),
  generatePeriod: (period: string, reason: string, password: string) =>
    apiClient.post<PayrollPeriod, { period: string; reason: string }>(
      `${base}/periods`,
      { period, reason },
      adminAuth(password)
    ),
  getPeriod: (period: string, signal: AbortSignal) =>
    apiClient.get<PayrollPeriod>(`${base}/periods/${period}`, { signal }),
  lockPeriod: (period: string, reason: string, password: string) =>
    apiClient.post<void, { reason: string }>(`${base}/periods/${period}/lock`, { reason }, adminAuth(password)),
  payPeriod: (period: string, reason: string, password: string) =>
    apiClient.post<void, { reason: string }>(`${base}/periods/${period}/pay`, { reason }, adminAuth(password))
};
