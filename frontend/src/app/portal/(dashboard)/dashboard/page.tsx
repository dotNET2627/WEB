"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, Pill } from "lucide-react";
import { portalAuthPath } from "@/lib/portal-auth";
import { PortalError, requestPortal } from "@/lib/portal-client";
import { PortalCodeForm } from "@/features/portal/PortalCodeForm";
import { AppointmentBooking } from "@/features/portal/AppointmentBooking";
import { dateTime, type Doctor, type Page, type Prescription, type Profile, type Visit } from "@/features/portal/portal-types";

const visitStatus: Record<string, string> = {
  Pending: "Chờ xác nhận",
  Confirmed: "Đã xác nhận",
  CheckedIn: "Đã đến",
  InProgress: "Đang khám",
  Completed: "Đã hoàn thành",
  Cancelled: "Đã hủy",
  NoShow: "Vắng mặt"
};

function expireSession() {
  window.location.replace(portalAuthPath("login", currentDestination()));
}

function currentDestination() {
  return window.location.hash === "#booking" ? "/portal/booking" : "/portal/dashboard";
}

function usePortalData<T>(resource: string, version = 0) {
  const key = `${resource}/${version}`;
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    void requestPortal<T>(resource, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setState({ key, data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof PortalError && error.status === 401) return expireSession();
        setState({
          key,
          error: error instanceof PortalError ? error.message : "Không thể tải dữ liệu. Hãy thử lại."
        });
      });
    return () => controller.abort();
  }, [key, resource]);
  return state?.key === key ? state : undefined;
}

function Records<T>({ title, icon, resource, empty, render }: {
  title: string;
  icon: ReactNode;
  resource: string;
  empty: string;
  render: (items: T[]) => ReactNode;
}) {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const result = usePortalData<Page<T>>(`${resource}?page=${page}`, attempt);
  const data = result?.data;
  const pages = data ? Math.ceil(data.totalCount / data.pageSize) : 0;
  const control = "min-h-11 rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50 disabled:opacity-50";

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
      <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight">{icon}{title}</h2>
      {result?.error ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <p role="alert" className="text-rose-800">{result.error}</p>
          <button type="button" className="font-semibold text-teal-800 underline" onClick={() => setAttempt((count) => count + 1)}>Thử lại</button>
        </div>
      ) : !data ? <p role="status" className="mt-4 text-sm text-slate-600">Đang tải…</p>
        : data.items.length === 0 ? <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">{empty}</p>
          : render(data.items)}
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between gap-2" aria-label={`Phân trang ${title.toLowerCase()}`}>
          <button className={control} disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</button>
          <span className="text-sm text-slate-600">{page} / {pages}</span>
          <button className={control} disabled={page >= pages} onClick={() => setPage(page + 1)}>Trang sau</button>
        </nav>
      )}
    </section>
  );
}

export default function PortalDashboard() {
  const [attempt, setAttempt] = useState(0);
  const account = usePortalData<{ hasLinkedRecord: boolean }>("account", attempt);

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
          Tài khoản của bạn đã đăng nhập. Nhập mã một lần do phòng khám cấp để mở lịch hẹn và toa thuốc. Mỗi mã có hiệu lực 15 phút.
        </p>
        <div className="mt-5"><PortalCodeForm linkAccount returnUrl="/portal/dashboard" /></div>
        <Link href="/portal#ho-tro" className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-brand hover:underline">
          Tôi cần mã từ phòng khám
        </Link>
      </section>
    );
  }

  return <LinkedPortal />;
}

function LinkedPortal() {
  const [revision, setRevision] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const profile = usePortalData<Profile>("me", attempt);
  const doctors = usePortalData<Doctor[]>("doctors", attempt);

  if (!profile?.data) {
    return profile?.error ? (
      <div>
        <p role="alert" className="text-sm text-rose-800">{profile.error}</p>
        <button type="button" className="mt-3 text-sm font-semibold text-teal-800 underline" onClick={() => setAttempt((count) => count + 1)}>Thử lại</button>
      </div>
    ) : <p role="status" className="text-sm text-slate-600">Đang mở hồ sơ của bạn…</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-teal-800">{profile.data.clinicName}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Hồ sơ của {profile.data.fullName}</h1>
        {profile.data.patientCode && <p className="mt-2 text-sm text-slate-600">Mã bệnh nhân {profile.data.patientCode}</p>}
      </div>
      {doctors?.data ? <AppointmentBooking doctors={doctors.data} onBooked={() => setRevision((count) => count + 1)} onExpired={expireSession} />
        : doctors?.error ? (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
            <h2 className="text-xl font-semibold">Đặt lịch khám</h2>
            <p className="mt-2 text-sm text-rose-800" role="alert">{doctors.error}</p>
            <button type="button" className="mt-3 text-sm font-semibold text-teal-800 underline" onClick={() => setAttempt((count) => count + 1)}>Tải lại bác sĩ</button>
          </section>
        ) : <p role="status" className="text-sm text-slate-600">Đang tải thông tin đặt lịch…</p>}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Records<Visit> key={revision} title="Lịch hẹn của tôi" icon={<CalendarDays size={20} className="text-teal-700" aria-hidden="true" />}
          resource="appointments" empty="Bạn chưa có lịch hẹn tại phòng khám này." render={(items) => (
            <ul className="mt-4 divide-y divide-slate-200 text-sm">
              {items.map((visit) => (
                <li key={visit.id} className="flex flex-wrap justify-between gap-2 py-3">
                  <div className="min-w-0 break-words">
                    <time dateTime={visit.startsAt} className="font-semibold">{dateTime.format(new Date(visit.startsAt))}</time>
                    {visit.doctorName && <p className="mt-1 text-slate-700">{visit.doctorName}</p>}
                    {visit.reason && <p className="mt-1 text-slate-600">{visit.reason}</p>}
                  </div>
                  <span className="self-start rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">{visitStatus[visit.status] ?? visit.status}</span>
                </li>
              ))}
            </ul>
          )} />
        <Records<Prescription> title="Toa thuốc của tôi" icon={<Pill size={20} className="text-teal-700" aria-hidden="true" />}
          resource="prescriptions" empty="Bạn chưa có toa thuốc được phát hành tại phòng khám này." render={(items) => (
            <ul className="mt-4 divide-y divide-slate-200 text-sm">
              {items.map((order) => (
                <li key={order.code} className="py-3">
                  <details>
                    <summary className="cursor-pointer py-1 font-semibold">
                      {order.code} · {order.status === "Dispensed" ? "Đã cấp thuốc" : "Đã phát hành"}
                    </summary>
                    {order.issuedAt && <time dateTime={order.issuedAt} className="block pt-1 text-slate-600">{dateTime.format(new Date(order.issuedAt))}</time>}
                    <ul className="mt-2 space-y-2 rounded-xl bg-slate-50 p-3">
                      {order.medicines.map((item, index) => (
                        <li key={`${item.name}/${index}`}>
                          <p className="font-medium">{item.name} · {item.quantity} {item.unit}</p>
                          <p className="text-slate-700">{item.dosage}</p>
                          {item.instructions && <p className="text-slate-700">{item.instructions}</p>}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          )} />
      </div>
    </div>
  );
}
