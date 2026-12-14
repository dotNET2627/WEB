import type { InvoiceStatus } from "@/types/invoice";

export type DashboardUnit = "day" | "month" | "year";
export type DashboardRange = { unit: DashboardUnit; from: string; to: string };
export type DashboardActivity = { date: string; newPatients: number; treatments: number };
export type DashboardProcedure = { name: string; count: number };
export type DashboardDebt = { patientId: string; patientName: string; total: number; paid: number; remaining: number };
export type ClinicReport = {
  activity: DashboardActivity[];
  procedures: DashboardProcedure[];
  debts: DashboardDebt[];
};

export interface FinancialReportDto {
  clinicId: string;
  from: string;
  to: string;

  // KPI Overview
  totalCollected: number;
  totalRefunded: number;
  cashCollected: number;
  transferCollected: number;
  cardCollected: number;
  insuranceCollected: number;
  otherCollected: number;
  totalTransactionsCount: number;

  // Invoices in period
  totalInvoiced: number;
  invoicesCount: number;
  paidInFullCount: number;
  partiallyPaidCount: number;
  unpaidCount: number;

  // Outstanding Debt
  totalOutstandingDebt: number;
  debtorsCount: number;

  // Detailed Lists
  transactions: FinancialPaymentTransactionDto[];
  invoices: FinancialInvoiceSummaryDto[];
  debtors: PatientDebtSummaryDto[];
}

export interface FinancialPaymentTransactionDto {
  paymentId?: string | null;
  refundedPaymentId?: string | null;
  invoiceId: string;
  invoiceNumber: string;
  patientId: string;
  patientName: string;
  patientCode?: string | null;
  amount: number;
  method: string;
  paidAt: string;
  reference?: string | null;
  note?: string | null;
}

export interface FinancialInvoiceSummaryDto {
  invoiceId: string;
  invoiceNumber: string;
  patientId: string;
  patientName: string;
  patientCode?: string | null;
  issuedAt: string;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  status: InvoiceStatus;
}

export interface PatientDebtSummaryDto {
  patientId: string;
  patientName: string;
  patientCode?: string | null;
  phoneNumber?: string | null;
  unpaidInvoicesCount: number;
  totalDebt: number;
  lastIssuedAt: string;
}
