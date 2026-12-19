export type ExpenseCategory =
  | "Supplies"
  | "Utilities"
  | "Rent"
  | "Salaries"
  | "Marketing"
  | "Equipment"
  | "Maintenance"
  | "Insurance"
  | "ProfessionalFees"
  | "Other";

export type ExpenseStatus = "Active" | "Cancelled";
export type ExpensePaymentStatus = "Paid" | "Unpaid";
export type ExpenseSourceType = "Manual" | "StockReceipt";
export type ExpensePaymentMethod = "Cash" | "Transfer" | "Card" | "Other";

export interface ExpenseDto {
  id: string;
  clinicId?: string;
  voucherNumber: string;
  category: ExpenseCategory | string;
  amount: number;
  expenseDate: string;
  description: string | null;
  reference: string | null;
  payee: string | null;
  paymentMethod: ExpensePaymentMethod | string;
  createdBy: string | null;
  createdByName: string | null;
  status: ExpenseStatus | string;
  paymentStatus: ExpensePaymentStatus | string;
  sourceType: ExpenseSourceType | string;
  sourceId: string | null;
  sourceReference: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateExpenseRequest {
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  description?: string | null;
  reference?: string | null;
  payee?: string | null;
  paymentMethod?: ExpensePaymentMethod;
  paymentStatus?: ExpensePaymentStatus;
}

export interface UpdateExpenseRequest {
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  description?: string | null;
  reference?: string | null;
  payee?: string | null;
  paymentMethod?: ExpensePaymentMethod;
  paymentStatus?: ExpensePaymentStatus;
}

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "Supplies",
  "Utilities",
  "Rent",
  "Salaries",
  "Marketing",
  "Equipment",
  "Maintenance",
  "Insurance",
  "ProfessionalFees",
  "Other",
];

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  Supplies: "Vật tư nha khoa",
  Utilities: "Điện nước & Tiện ích",
  Rent: "Thuê mặt bằng",
  Salaries: "Lương & Thưởng",
  Marketing: "Marketing",
  Equipment: "Trang thiết bị",
  Maintenance: "Bảo trì & Sửa chữa",
  Insurance: "Bảo hiểm",
  ProfessionalFees: "Phí chuyên môn",
  Other: "Chi phí khác",
};

export const EXPENSE_PAYMENT_METHOD_LABELS: Record<string, string> = {
  Cash: "Tiền mặt",
  Transfer: "Chuyển khoản",
  Card: "Thẻ / POS",
  Other: "Khác",
};

export const EXPENSE_STATUS_LABELS: Record<string, string> = {
  Active: "Hiệu lực",
  Cancelled: "Đã hủy",
};

export const EXPENSE_PAYMENT_STATUS_LABELS: Record<string, string> = {
  Paid: "Đã thanh toán",
  Unpaid: "Chưa thanh toán",
};

export const EXPENSE_SOURCE_LABELS: Record<string, string> = {
  Manual: "Tạo thủ công",
  StockReceipt: "Nhập kho",
};
