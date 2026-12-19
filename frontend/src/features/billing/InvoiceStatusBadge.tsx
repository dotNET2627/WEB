import type { InvoiceStatus } from "@/types/invoice";

interface InvoiceStatusBadgeProps {
  status: InvoiceStatus;
}

const STATUS_CONFIG: Record<
  InvoiceStatus,
  { label: string; className: string }
> = {
  Unpaid: {
    label: "Chưa thanh toán",
    className:
      "bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
  },
  PartiallyPaid: {
    label: "Thanh toán một phần",
    className:
      "bg-[var(--status-info-bg)] text-[var(--status-info-fg)]",
  },
  Paid: {
    label: "Đã thanh toán",
    className:
      "bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
  },
  Cancelled: {
    label: "Đã hủy",
    className:
      "bg-[var(--status-neutral-bg)] text-[var(--status-neutral-fg)]",
  },
};

export function InvoiceStatusBadge({ status }: InvoiceStatusBadgeProps) {
  const { label, className } = STATUS_CONFIG[status] ?? {
    label: status,
    className: "bg-gray-100 text-gray-600",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}
    >
      {label}
    </span>
  );
}
