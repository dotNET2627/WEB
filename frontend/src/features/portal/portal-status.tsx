const visitLabels: Record<string, string> = {
  Pending: "Chờ xác nhận",
  Confirmed: "Đã xác nhận",
  CheckedIn: "Đã đến",
  InProgress: "Đang khám",
  Completed: "Đã hoàn thành",
  Cancelled: "Đã hủy",
  NoShow: "Vắng mặt",
};

const prescriptionLabels: Record<string, string> = {
  Draft: "Bản nháp",
  Issued: "Đã phát hành",
  Dispensed: "Đã cấp thuốc",
  Cancelled: "Đã hủy",
};

const invoiceLabels: Record<string, string> = {
  Unpaid: "Chưa thanh toán",
  PartiallyPaid: "Thanh toán một phần",
  Paid: "Đã thanh toán",
  Cancelled: "Đã hủy",
};

const labelsByKind = {
  visit: visitLabels,
  prescription: prescriptionLabels,
  invoice: invoiceLabels,
} as const;

const toothConditionLabels: Record<string, string> = {
  Healthy: "Bình thường",
  Caries: "Sâu răng",
  Filled: "Đã trám",
  Extracted: "Đã nhổ",
  Crown: "Răng chụp",
  RootCanon: "Điều trị tủy",
  RootCanal: "Điều trị tủy",
  Bridge: "Cầu răng",
  Implant: "Cấy ghép Implant",
};

const toothSurfaceLabels: Record<string, string> = {
  M: "mặt gần",
  D: "mặt xa",
  O: "mặt nhai",
  B: "mặt ngoài",
  L: "mặt trong",
};

export function toothConditionLabel(condition: string): string {
  return toothConditionLabels[condition] ?? "Đang cập nhật";
}

export function toothSurfaceLabel(surface: string): string {
  return toothSurfaceLabels[surface] ?? "";
}

export function visitStatusLabel(status: string): string {
  return visitLabels[status] ?? "Đang cập nhật";
}

const toneByStatus: Record<string, string> = {
  Pending: "bg-amber-50 text-amber-900 ring-amber-200",
  Confirmed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  CheckedIn: "bg-teal-50 text-teal-800 ring-teal-200",
  InProgress: "bg-teal-50 text-teal-800 ring-teal-200",
  Completed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  Dispensed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  Issued: "bg-slate-100 text-slate-700 ring-slate-200",
  Paid: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  Unpaid: "bg-amber-50 text-amber-900 ring-amber-200",
  PartiallyPaid: "bg-amber-50 text-amber-900 ring-amber-200",
  Cancelled: "bg-rose-50 text-rose-800 ring-rose-200",
  NoShow: "bg-rose-50 text-rose-800 ring-rose-200",
};

export function StatusBadge({ kind, status }: { kind: "visit" | "prescription" | "invoice"; status: string }) {
  const tone = toneByStatus[status] ?? "bg-slate-100 text-slate-700 ring-slate-200";
  return (
    <span className={`inline-flex self-start rounded-lg px-2 py-1 text-xs font-medium ring-1 ${tone}`}>
      {labelsByKind[kind][status] ?? "Đang cập nhật"}
    </span>
  );
}
