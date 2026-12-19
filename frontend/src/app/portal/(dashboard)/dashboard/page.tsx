"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarDays, ChevronRight, ClipboardList, Pill, Receipt, ShieldCheck, WalletCards } from "lucide-react";
import { PortalCodeForm } from "@/features/portal/PortalCodeForm";
import { usePortalData } from "@/features/portal/PortalRecords";
import type { Invoice, Page, Prescription, Profile, Visit } from "@/features/portal/portal-types";
import { dateTime } from "@/features/portal/portal-types";
import { VisitList } from "@/features/portal/VisitList";
import { PrescriptionCard } from "@/features/portal/PrescriptionCard";
import { EmptyState, LockedState, ErrorState, ListSkeleton } from "@/features/portal/PortalStates";
import { StatusBadge } from "@/features/portal/portal-status";
import { requestPortal } from "@/lib/portal-client";
import {
  portalCardPadded,
  portalHeading,
  portalSecondaryButton,
  portalSubtext,
  PortalSectionHeading,
  StatCard,
  VerificationBadge,
  BranchTag,
} from "@/components/portal/portal-ui";

const upcomingStatuses = new Set(["Pending", "Confirmed", "CheckedIn", "InProgress"]);

export default function PortalDashboard() {
  const [attempt, setAttempt] = useState(0);
  const account = usePortalData<{ hasLinkedRecord: boolean; profileRequired?: boolean; locked?: boolean }>("account", attempt);

  if (!account?.data) {
    return account?.error ? (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
        <p>{account.error}</p>
        <button type="button" className="mt-3 font-semibold underline" onClick={() => setAttempt((count) => count + 1)}>Thử lại</button>
      </div>
    ) : <p role="status" className="text-sm text-slate-600">Đang mở hồ sơ của bạn…</p>;
  }

  if (account.data.locked) {
    return <LockedState />;
  }

  if (!account.data.hasLinkedRecord) {
    return (
      <section className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-semibold text-brand">Cổng bệnh nhân</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Chưa liên kết hồ sơ</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">
          Nhận mã qua email để xem lịch hẹn và toa thuốc. Nếu đã có mã từ phòng khám, bạn có thể nhập ngay bên dưới.
        </p>
        <Link href="/portal/booking" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-brand underline underline-offset-4">Chưa có hồ sơ? Tạo hồ sơ tại chi nhánh</Link>
        <div className="mt-5"><PortalCodeForm linkAccount returnUrl="/portal/dashboard" /></div>
      </section>
    );
  }

  if (account.data.profileRequired) {
    return (
      <section className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-sm font-semibold text-brand">Cổng bệnh nhân</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Chọn hồ sơ để tiếp tục</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">Tài khoản đang quản lý nhiều hồ sơ. Hãy chọn hồ sơ trước khi tiếp tục.</p>
        <Link href="/portal/profile" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-brand underline underline-offset-4">Chọn hồ sơ</Link>
      </section>
    );
  }

  return <PortalHome attempt={attempt} onRetry={() => setAttempt((count) => count + 1)} />;
}

function PortalHome({ attempt, onRetry }: { attempt: number; onRetry: () => void }) {
  const profile = usePortalData<Profile>("me", attempt);
  const appointments = usePortalData<Page<Visit>>("appointments?page=1", attempt);
  const prescriptions = usePortalData<Page<Prescription>>("prescriptions?page=1", attempt);
  const [now] = useState(() => Date.now());

  // ponytail: cộng dồn mọi trang hóa đơn (tối đa 10 trang) thay vì chỉ trang đầu; nợ chỉ hiện khi tổng > 0.
  const [debt, setDebt] = useState<number>();
  const [debtStatus, setDebtStatus] = useState<"Unpaid" | "PartiallyPaid" | null>(null);
  const [debtError, setDebtError] = useState("");
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        let sum = 0;
        let hasUnpaid = false;
        let hasPartial = false;
        let fetched = 0;
        let total = Infinity;
        for (let page = 1; page <= 10 && fetched < total; page++) {
          const data = await requestPortal<Page<Invoice>>(`invoices?page=${page}`);
          total = data.totalCount;
          fetched += data.items.length;
          sum += data.items.reduce((acc, invoice) => acc + invoice.outstandingAmount, 0);
          hasUnpaid ||= data.items.some((i) => i.status === "Unpaid" && i.outstandingAmount > 0);
          hasPartial ||= data.items.some((i) => i.status === "PartiallyPaid" && i.outstandingAmount > 0);
          if (data.items.length === 0) break;
        }
        if (!cancelled) { setDebt(sum); setDebtStatus(hasUnpaid ? "Unpaid" : hasPartial ? "PartiallyPaid" : null); setDebtError(""); }
      } catch (cause) {
        if (!cancelled) setDebtError(cause instanceof Error ? cause.message : "Không thể tải dữ liệu. Hãy thử lại.");
      }
    })();
    return () => { cancelled = true; };
  }, [attempt]);

  if (!profile?.data) {
    return profile?.error ? <ErrorState message={profile.error} onRetry={onRetry} /> : <ListSkeleton />;
  }

  const next = appointments?.data?.items
    .filter((visit) => upcomingStatuses.has(visit.status))
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())[0];
  const latestPrescription = prescriptions?.data?.items[0];
  const pendingVerification = profile.data.verificationStatus === "Pending";

  const week = 7 * 24 * 60 * 60 * 1000;
  const alerts: Array<{ key: string; icon: typeof Receipt; title: string; desc: string; href: string }> = [];
  if (debt !== undefined && debt > 0) {
    alerts.push({
      key: "debt", icon: Receipt,
      title: `Còn ${debt.toLocaleString("vi-VN")} đ chưa thanh toán`,
      desc: "Xem chi tiết và thanh toán khi thuận tiện.",
      href: "/portal/invoices",
    });
  }
  if (next && new Date(next.startsAt).getTime() >= now && new Date(next.startsAt).getTime() <= now + week) {
    alerts.push({
      key: "visit", icon: CalendarDays,
      title: `Lịch hẹn ${dateTime.format(new Date(next.startsAt))}`,
      desc: next.doctorName ?? "Phòng khám sẽ xác nhận lịch hẹn.",
      href: "/portal/records",
    });
  }
  if (latestPrescription?.issuedAt && new Date(latestPrescription.issuedAt).getTime() >= now - week) {
    alerts.push({
      key: "rx", icon: Pill,
      title: "Toa thuốc mới đã được phát hành",
      desc: "Xem hướng dẫn dùng thuốc.",
      href: "/portal/prescriptions",
    });
  }
  const shownAlerts = alerts.slice(0, 3);

  const guideSteps = [
    {
      title: "Đặt lịch khám",
      desc: "Chọn bác sĩ, ngày và giờ phù hợp.",
      links: [{ href: "/portal/booking", label: "Đặt lịch" }],
    },
    {
      title: "Đến khám đúng giờ",
      desc: "Mang giấy tờ tùy thân và mã bệnh nhân nếu có.",
      links: [{ href: "/portal/records", label: "Xem sổ khám" }],
    },
    {
      title: "Xem toa & thanh toán",
      desc: "Theo dõi đơn thuốc và hóa đơn trong cổng.",
      links: [
        { href: "/portal/prescriptions", label: "Toa thuốc" },
        { href: "/portal/invoices", label: "Hóa đơn" },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      <section className={`${portalCardPadded} relative overflow-hidden`}>
        <div aria-hidden="true" className="pointer-events-none absolute -right-14 -top-14 size-44 rounded-full bg-brand-soft" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <BranchTag name={profile.data.clinicName} />
            </div>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Xin chào, {profile.data.fullName}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {pendingVerification ? (
                <VerificationBadge status={profile.data.verificationStatus} />
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                  <ShieldCheck size={14} className="text-emerald-600" aria-hidden="true" /> Hồ sơ đã xác minh
                </span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link href="/portal/records" className={portalSecondaryButton}>
              <ClipboardList size={17} aria-hidden="true" /> Sổ khám
            </Link>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Lịch sắp tới"
          value={next ? "1" : "0"}
          hint={next ? dateTime.format(new Date(next.startsAt)) : "Chưa có lịch sắp tới"}
          icon={CalendarDays}
          href="/portal/booking"
        />
        <StatCard
          label="Công nợ"
          value={debt === undefined ? "—" : `${debt.toLocaleString("vi-VN")} đ`}
          hint={debt && debt > 0 ? "Còn khoản cần thanh toán" : "Không có công nợ"}
          icon={WalletCards}
          tone={debt && debt > 0 ? "warning" : "default"}
          href="/portal/invoices"
        />
        <StatCard
          label="Đơn thuốc gần nhất"
          value={latestPrescription ? "Có" : "Chưa có"}
          hint={latestPrescription?.issuedAt ? dateTime.format(new Date(latestPrescription.issuedAt)) : "Chưa phát hành đơn thuốc"}
          icon={Pill}
          href="/portal/prescriptions"
        />
      </div>

      {shownAlerts.length > 0 && (
        <section className={portalCardPadded} aria-labelledby="portal-alerts">
          <PortalSectionHeading icon={Receipt} title="Thông báo" description="Cập nhật từ hồ sơ của bạn." />
          <ul className="mt-3 divide-y divide-slate-100">
            {shownAlerts.map(({ key, icon: Icon, title, desc, href }) => (
              <li key={key}>
                <Link href={href} className="group flex min-h-14 items-center gap-3 py-3 text-slate-900 transition hover:text-brand">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{title}</span>
                    <span className="mt-0.5 block text-sm text-slate-600">{desc}</span>
                  </span>
                  <ChevronRight size={18} className="shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className={portalCardPadded}>
          <PortalSectionHeading
            icon={CalendarDays}
            title="Lịch hẹn tiếp theo"
            action={<Link href="/portal/booking" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline underline-offset-4">Đặt lịch</Link>}
          />
          {appointments?.error ? <ErrorState message={appointments.error} onRetry={onRetry} />
            : !appointments?.data ? <ListSkeleton />
              : next ? <VisitList visits={[next]} />
                : <EmptyState message="Bạn chưa có lịch hẹn sắp tới tại phòng khám này." />}
        </section>

        <section className={portalCardPadded}>
          <PortalSectionHeading
            icon={Pill}
            title="Toa thuốc mới nhất"
            action={latestPrescription ? <Link href="/portal/prescriptions" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline underline-offset-4">Xem tất cả</Link> : undefined}
          />
          {prescriptions?.error ? <ErrorState message={prescriptions.error} onRetry={onRetry} />
            : !prescriptions?.data ? <ListSkeleton />
              : latestPrescription ? (
                <div className="mt-4"><PrescriptionCard order={latestPrescription} /></div>
              ) : <EmptyState message="Bạn chưa có toa thuốc được phát hành tại phòng khám này." />}
        </section>
      </div>

      {debtError ? (
        <section className={portalCardPadded}>
          <PortalSectionHeading icon={Receipt} title="Công nợ" />
          <ErrorState message={debtError} onRetry={onRetry} />
        </section>
      ) : debt !== undefined && debt > 0 ? (
        <section className={portalCardPadded}>
          <PortalSectionHeading icon={Receipt} title="Công nợ còn lại" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-2xl font-semibold tabular-nums text-slate-900">{debt.toLocaleString("vi-VN")} đ</p>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              {debtStatus && <StatusBadge kind="invoice" status={debtStatus} />}
              <Link href="/portal/invoices" className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4">
                Xem hóa đơn
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      <section className={portalCardPadded} aria-labelledby="portal-guide">
        <h2 id="portal-guide" className={portalHeading}>Bắt đầu nhanh</h2>
        <p className={portalSubtext}>Ba bước để dùng cổng bệnh nhân.</p>
        <ol className="mt-4 grid gap-3 md:grid-cols-3">
          {guideSteps.map((step, index) => (
            <li key={step.title} className="flex gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-sm font-semibold text-white" aria-hidden="true">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">{step.title}</p>
                <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{step.desc}</p>
                <p className="mt-1 flex flex-wrap gap-x-4">
                  {step.links.map((link) => (
                    <Link key={link.href} href={link.href} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline underline-offset-4">
                      {link.label}
                    </Link>
                  ))}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
