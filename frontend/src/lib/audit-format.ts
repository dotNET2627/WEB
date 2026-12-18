export interface AuditFormatContext {
  roleName: (id: string) => string | undefined;
  clinicName: (id: string) => string | undefined;
  permissionLabel: (permission: string) => string;
}

export interface AuditChangeRow {
  label: string;
  before: string;
  after: string;
}

const labels: Record<string, string> = {
  FullName: "Họ và tên",
  Phone: "Số điện thoại",
  Address: "Địa chỉ",
  IsActive: "Trạng thái tài khoản",
  AccessFailedCount: "Số lần đăng nhập sai",
  LockoutEnd: "Khóa đăng nhập đến",
  DefaultClinicId: "Chi nhánh mặc định",
  Assignments: "Phân công vai trò",
  Name: "Tên vai trò",
  Description: "Mô tả",
  Permissions: "Quyền hạn",
  Invoices: "Hóa đơn",
  Unallocated: "Tiền chưa phân bổ",
  paidAmount: "Số tiền đã thu",
  refundId: "Mã hoàn tiền",
  paymentId: "Mã thanh toán",
  amount: "Số tiền",
  method: "Phương thức",
  clinicId: "Chi nhánh",
  Id: "Mã",
  Amount: "Số tiền",
  Status: "Trạng thái",
  ReviewReason: "Lý do",
  ActorId: "Tài khoản được lọc",
  Operation: "Hành động được lọc",
  From: "Từ thời gian",
  To: "Đến thời gian",
  Count: "Số bản ghi",
  UserId: "Nhân sự",
  BaseSalary: "Lương cơ bản",
  EffectiveFrom: "Ngày hiệu lực",
  EffectiveTo: "Ngày kết thúc",
  Note: "Ghi chú",
  Period: "Kỳ lương",
  Category: "Loại thưởng",
  Reason: "Lý do",
  AwardedAt: "Ngày thưởng",
  CreatedAt: "Thời điểm tạo",
  CreatedBy: "Người tạo",
  ApprovedAt: "Thời điểm duyệt",
  PaidAt: "Thời điểm chi",
  VoidReason: "Lý do hủy",
  VoidedAt: "Thời điểm hủy",
  TotalSalary: "Tổng lương",
  TotalBonus: "Tổng thưởng",
  TotalNetPay: "Tổng chi",
  ItemCount: "Số nhân sự",
  GeneratedAt: "Thời điểm tạo bảng lương",
  LockedAt: "Thời điểm khóa"
};

const clinicKeys = new Set(["DefaultClinicId", "ClinicId", "clinicId"]);
const idKeys = new Set(["refundId", "paymentId", "Id", "UserId", "CreatedBy"]);
const moneyKeys = new Set([
  "paidAmount", "amount", "Amount", "Payment", "Unallocated", "Before", "After",
  "BaseSalary", "TotalSalary", "TotalBonus", "TotalNetPay"
]);
const dateKeys = new Set([
  "LockoutEnd", "From", "To",
  "CreatedAt", "ApprovedAt", "PaidAt", "VoidedAt", "GeneratedAt", "LockedAt"
]);
const dateOnlyKeys = new Set(["EffectiveFrom", "EffectiveTo", "AwardedAt"]);

const paymentMethods: Record<string, string> = {
  Cash: "Tiền mặt",
  Card: "Thẻ ngân hàng (POS)",
  Transfer: "Chuyển khoản (VietQR)",
  Insurance: "Bảo hiểm",
  Other: "Khác"
};

const transferStatuses: Record<string, string> = {
  Manual: "Thủ công",
  Applied: "Đã áp dụng",
  Matched: "Đã khớp",
  NeedsReview: "Cần kiểm tra"
};

const payrollStatuses: Record<string, string> = {
  pending: "Chờ duyệt",
  approved: "Đã duyệt",
  paid: "Đã chi",
  void: "Đã hủy",
  draft: "Nháp",
  locked: "Đã khóa"
};

const bonusCategories: Record<string, string> = {
  overtime: "Tăng ca",
  performance: "Thành tích",
  holiday: "Lễ",
  other: "Khác"
};

function labelFor(key: string): string {
  return labels[key] ?? key;
}

function money(value: unknown): string {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? `${amount.toLocaleString("vi-VN")} đ` : String(value ?? "");
}

function shortId(id: unknown): string {
  const text = String(id ?? "");
  return text.length > 12 ? `${text.slice(0, 8)}…` : text;
}

function formatValue(key: string, value: unknown, context: AuditFormatContext): string {
  if (value === null || value === undefined) return "—";
  if (key === "IsActive") return value ? "Hoạt động" : "Vô hiệu hóa";
  if (key === "method") return paymentMethods[String(value)] ?? String(value);
  if (key === "Status") return payrollStatuses[String(value)] ?? transferStatuses[String(value)] ?? String(value);
  if (key === "Category") return bonusCategories[String(value)] ?? String(value);
  if (clinicKeys.has(key)) return context.clinicName(String(value)) ?? String(value);
  if (key === "RoleId") return context.roleName(String(value)) ?? String(value);
  if (dateKeys.has(key) && typeof value === "string" && !Number.isNaN(Date.parse(value)))
    return new Date(value).toLocaleString("vi-VN");
  if (dateOnlyKeys.has(key) && typeof value === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  }
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "number") return moneyKeys.has(key) ? money(value) : value.toLocaleString("vi-VN");
  if (idKeys.has(key)) return shortId(value);

  if (Array.isArray(value)) {
    if (value.length === 0) return key === "Permissions" ? "Không có quyền" : "—";
    if (key === "Permissions") return value.map((item) => context.permissionLabel(String(item))).join(", ");
    if (key === "Assignments")
      return value
        .map((item) => {
          const assignment = item as Record<string, unknown>;
          const role = context.roleName(String(assignment.RoleId)) ?? "Vai trò đã xóa";
          const clinic = assignment.ClinicId ? context.clinicName(String(assignment.ClinicId)) ?? "Chi nhánh không xác định" : "Toàn hệ thống";
          return `${role} · ${clinic}`;
        })
        .join("; ");
    if (key === "Invoices")
      return value
        .map((item) => {
          const invoice = item as Record<string, unknown>;
          return `Hóa đơn ${shortId(invoice.Id)}: ${money(invoice.Payment)}`;
        })
        .join("; ");
    return value.map((item) => formatValue(key, item, context)).join(", ");
  }

  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([childKey, childValue]) => `${labelFor(childKey)}: ${formatValue(childKey, childValue, context)}`)
      .join("; ");
  }

  if (moneyKeys.has(key)) return money(value);
  return String(value);
}

function parseSnapshot(value: string | null): unknown {
  if (!value) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function asObject(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function formatAuditChanges(
  before: string | null,
  after: string | null,
  operation: string,
  context: AuditFormatContext
): AuditChangeRow[] {
  if (!before && !after) return [];

  const parsedBefore = parseSnapshot(before);
  const parsedAfter = parseSnapshot(after);

  if (operation === "auth.clinic_impersonated") {
    return [{
      label: "Chi nhánh",
      before: parsedBefore === undefined ? "—" : context.clinicName(String(parsedBefore)) ?? String(parsedBefore),
      after: parsedAfter === undefined ? "—" : context.clinicName(String(parsedAfter)) ?? String(parsedAfter)
    }];
  }

  const beforeObject = asObject(parsedBefore);
  const afterObject = asObject(parsedAfter);

  if (!beforeObject && !afterObject) {
    return [{
      label: "Giá trị",
      before: parsedBefore === undefined ? "—" : String(parsedBefore),
      after: parsedAfter === undefined ? "—" : String(parsedAfter)
    }];
  }

  const keys = [...new Set([...Object.keys(beforeObject ?? {}), ...Object.keys(afterObject ?? {})])];
  return keys
    .map((key) => ({
      label: labelFor(key),
      before: formatValue(key, beforeObject?.[key], context),
      after: formatValue(key, afterObject?.[key], context)
    }))
    .filter((row) => row.before !== row.after);
}
