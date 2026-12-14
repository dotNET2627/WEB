"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarDays, Pill, Receipt } from "lucide-react";
import { PortalCodeForm } from "@/features/portal/PortalCodeForm";
import { usePortalData } from "@/features/portal/PortalRecords";
import type { Invoice, Page, Prescription, Profile, Visit } from "@/features/portal/portal-types";
import { VisitList } from "@/features/portal/VisitList";
import { PrescriptionCard } from "@/features/portal/PrescriptionCard";
import { EmptyState, ErrorState, ListSkeleton } from "@/features/portal/PortalStates";
import { StatusBadge } from "@/features/portal/portal-status";
import { requestPortal } from "@/lib/portal-client";

const upcomingStatuses = new Set(["Pending", "Confirmed", "CheckedIn", "InProgress"]);
const cardClass = "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8";

export default function PortalDashboard() {
  const [attempt, setAttempt] = useState(0);
  const account = usePortalData<{ hasLinkedRecord: boolean; profileRequired?: boolean }>("account", attempt);

  if (!account?.data) {
    return account?.error ? (
      <div>
        <p role="alert" className="text-sm text-rose-800">{account.error}</p>
        <button type="button" className="mt-3 text-sm font-semibold text-teal-800 underline" onClick={() => setAttempt((count) => count + 1)}>Thử lại</button>
      </div>
    ) : <p role="status" className="text-sm text-slate-600">Đang mở hồ sơ của bạn…</p>;
  }

  if (!account.data.hasLinkedRecord) {
    return (
      <section className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
        <p className="text-sm font-medium text-teal-800">Cổng bệnh nhân</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Chưa liên kết hồ sơ</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">
          Nhận mã qua email để xem lịch hẹn và toa thuốc. Nếu đã có mã từ phòng khám, bạn có thể nhập ngay bên dưới.
        </p>
        <Link href="/portal/booking" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline">Chưa có hồ sơ? Tạo hồ sơ tại chi nhánh</Link>
        <div className="mt-5"><PortalCodeForm linkAccount returnUrl="/portal/dashboard" /></div>
      </section>
    );
  }

  if (account.data.profileRequired) {
    return (
      <section className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
        <p className="text-sm font-medium text-teal-800">Cổng bệnh nhân</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Chọn hồ sơ để tiếp tục</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">Tài khoản đang quản lý nhiều hồ sơ. Hãy chọn hồ sơ trước khi tiếp tục.</p>
        <Link href="/portal/profile" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline">Chọn hồ sơ</Link>
      </section>
    );
  }

  return <PortalHome attempt={attempt} onRetry={() => setAttempt((count) => count + 1)} />;
}

function PortalHome({ attempt, onRetry }: { attempt: number; onRetry: () => void }) {
  const profile = usePortalData<Profile>("me", attempt);
  const appointments = usePortalData<Page<Visit>>("appointments?page=1", attempt);
  const prescriptions = usePortalData<Page<Prescription>>("prescriptions?page=1", attempt);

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

  return (
    <div className="space-y-6">
      <section className={cardClass}>
        <p className="text-sm font-medium text-teal-800">{profile.data.clinicName}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Xin chào, {profile.data.fullName}</h1>
        <p className="mt-2 text-sm text-slate-600">
          {profile.data.patientCode ? `Mã bệnh nhân ${profile.data.patientCode}` : "Chưa cấp mã"}
        </p>
        {profile.data.verificationStatus === "Pending" && (
          <p className="mt-3">
            <span className="inline-flex rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
              Chưa xác minh · phòng khám sẽ xác minh khi bạn đến
            </span>
          </p>
        )}
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className={cardClass}>
          <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-slate-900">
            <CalendarDays size={20} className="text-teal-700" aria-hidden="true" /> Lịch hẹn tiếp theo
          </h2>
          {appointments?.error ? <ErrorState message={appointments.error} onRetry={onRetry} />
            : !appointments?.data ? <ListSkeleton />
              : next ? <VisitList visits={[next]} />
                : <EmptyState message="Bạn chưa có lịch hẹn sắp tới tại phòng khám này." />}
          <Link href="/portal/booking"
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-lg bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800">
            Đặt lịch
          </Link>
        </section>

        <section className={cardClass}>
          <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-slate-900">
            <Pill size={20} className="text-teal-700" aria-hidden="true" /> Toa thuốc mới nhất
          </h2>
          {prescriptions?.error ? <ErrorState message={prescriptions.error} onRetry={onRetry} />
            : !prescriptions?.data ? <ListSkeleton />
              : latestPrescription ? (
                <>
                  <div className="mt-4"><PrescriptionCard order={latestPrescription} /></div>
                  <Link href="/portal/prescriptions" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline">
                    Xem tất cả toa thuốc
                  </Link>
                </>
              ) : <EmptyState message="Bạn chưa có toa thuốc được phát hành tại phòng khám này." />}
        </section>
      </div>

      {debtError ? (
        <section className={cardClass}>
          <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-slate-900">
            <Receipt size={20} className="text-teal-700" aria-hidden="true" /> Công nợ
          </h2>
          <ErrorState message={debtError} onRetry={onRetry} />
        </section>
      ) : debt !== undefined && debt > 0 ? (
        <section className={cardClass}>
          <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-slate-900">
            <Receipt size={20} className="text-teal-700" aria-hidden="true" /> Công nợ còn lại
          </h2>
          <p className="mt-3 text-2xl font-semibold">{debt.toLocaleString("vi-VN")} đ</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
            {debtStatus && <StatusBadge kind="invoice" status={debtStatus} />}
            <Link href="/portal/invoices" className="inline-flex min-h-11 items-center font-semibold text-teal-800 underline">
              Xem hóa đơn
            </Link>
          </p>
        </section>
      ) : null}
    </div>
  );
}
