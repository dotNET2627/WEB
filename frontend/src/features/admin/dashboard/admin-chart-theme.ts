import type { AdminAppointmentStatus } from "@/services/admin-dashboard-service";

/** Palette biểu đồ Admin theo token thiết kế (teal/info/success/warning/danger/neutral + grid/tick). */
export const ADMIN_CHART_COLORS = {
  Pending: "#B45309",
  Confirmed: "#1D4E89",
  CheckedIn: "#6B7280",
  InProgress: "#0E6B6B",
  Completed: "#1B6B3A",
  Cancelled: "#9C1C12",
  NoShow: "#6B7280",
  collected: "#0E6B6B",
  outstanding: "#B45309",
  appointments: "#1D4E89",
  completed: "#1B6B3A",
  grid: "#D9DEE3",
  tick: "#4B5563"
} as const;

export const ADMIN_APPOINTMENT_STATUSES: readonly AdminAppointmentStatus[] = [
  "Pending",
  "Confirmed",
  "CheckedIn",
  "InProgress",
  "Completed",
  "Cancelled",
  "NoShow"
];

export const ADMIN_STATUS_LABELS: Record<AdminAppointmentStatus, string> = {
  Pending: "Chờ xác nhận",
  Confirmed: "Đã xác nhận",
  CheckedIn: "Đã đến",
  InProgress: "Đang khám",
  Completed: "Hoàn thành",
  Cancelled: "Đã hủy",
  NoShow: "Vắng mặt"
};

const numberFormatter = new Intl.NumberFormat("vi-VN");
const compactFormatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const percentFormatter = new Intl.NumberFormat("vi-VN", {
  style: "percent",
  maximumFractionDigits: 1
});

export function formatChartNumber(value: number): string {
  return numberFormatter.format(value);
}

export function formatChartPercent(ratio: number): string {
  return percentFormatter.format(Number.isFinite(ratio) ? ratio : 0);
}

export { formatVND as formatChartVnd } from "@/lib/format";

/** Rút gọn tiền cho trục Y: `tr` cho triệu, `k` cho nghìn. */
export function formatCompactVnd(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${compactFormatter.format(value / 1_000_000)}tr`;
  if (abs >= 1_000) return `${compactFormatter.format(value / 1_000)}k`;
  return compactFormatter.format(value);
}

/** `yyyy-MM-dd` -> `dd/MM` cho trục X. */
export function formatChartDate(dateKey: string): string {
  const [year, month, day] = dateKey.split("-");
  if (!year || !month || !day) return dateKey;
  return `${day}/${month}`;
}

/** `yyyy-MM-dd` -> `dd/MM/yyyy` cho tooltip và bảng số liệu. */
export function formatChartDateFull(dateKey: string): string {
  const [year, month, day] = dateKey.split("-");
  if (!year || !month || !day) return dateKey;
  return `${day}/${month}/${year}`;
}

/** % thay đổi so với kỳ trước (1 chữ số thập phân); `null` nếu kỳ trước <= 0. */
export function percentChange(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null;
  const rounded = Math.round(((current - previous) / previous) * 1000) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}
