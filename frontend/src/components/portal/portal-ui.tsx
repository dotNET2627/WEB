import Link from "next/link";
import type { ReactNode } from "react";
import { CheckCircle2, Clock3, MapPin, type LucideIcon } from "lucide-react";

export const portalCard = "rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]";
export const portalCardPadded = portalCard + " p-5 sm:p-6";
export const portalHeading = "text-lg font-semibold tracking-tight text-slate-900 sm:text-xl";
export const portalSubtext = "mt-1 text-sm leading-relaxed text-slate-600";
export const portalPrimaryButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-60";
export const portalSecondaryButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:border-brand/50 hover:text-brand disabled:opacity-60";

export function PortalPageHeader({
  eyebrow,
  title,
  description,
  actions,
  meta,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="text-sm font-semibold text-brand">{eyebrow}</p>}
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">{description}</p>}
        {meta && <div className="mt-3 flex flex-wrap items-center gap-2">{meta}</div>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function PortalSectionHeading({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className={`flex items-center gap-2.5 ${portalHeading}`}>
          {Icon && <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand"><Icon size={18} aria-hidden="true" /></span>}
          <span className="min-w-0">{title}</span>
        </h2>
        {description && <p className={portalSubtext}>{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  href,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  href?: string;
  tone?: "default" | "warning" | "success";
}) {
  const tones = {
    default: "bg-brand-soft text-brand",
    warning: "bg-amber-50 text-amber-800",
    success: "bg-emerald-50 text-emerald-700",
  } as const;
  const body = (
    <div className="flex h-full items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        <p className="mt-1.5 truncate text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">{value}</p>
        {hint && <p className="mt-1 text-xs leading-relaxed text-slate-500">{hint}</p>}
      </div>
      {Icon && <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${tones[tone]}`}><Icon size={19} aria-hidden="true" /></span>}
    </div>
  );
  return href ? (
    <Link href={href} className={`${portalCardPadded} block transition hover:border-brand/40 hover:shadow-md`}>{body}</Link>
  ) : (
    <div className={portalCardPadded}>{body}</div>
  );
}

export function VerificationBadge({ status }: { status: string }) {
  if (status === "Verified") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
        <CheckCircle2 size={13} aria-hidden="true" /> Đã xác minh
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
      <Clock3 size={13} aria-hidden="true" /> Chưa xác minh · phòng khám sẽ xác minh khi bạn đến
    </span>
  );
}

export function BranchTag({ name }: { name: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
      <MapPin size={12} className="shrink-0" aria-hidden="true" />
      <span className="truncate">{name}</span>
    </span>
  );
}
