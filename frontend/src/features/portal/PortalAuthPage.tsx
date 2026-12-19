"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CalendarDays, FileHeart, ReceiptText, ShieldCheck } from "lucide-react";
import { SITE } from "@/config/site";
import { AccessLoading } from "@/components/ui/access-page";
import { PatientRecordForm } from "./PatientRecordForm";
import { PatientCredentialsForm } from "./PatientCredentialsForm";
import { GooglePortalSignIn } from "./GooglePortalSignIn";
import { portalAuthPath, portalDestination, type PortalAuthMode } from "@/lib/portal-auth";

const errors: Record<string, string> = {
  unauthorized: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  account_not_registered: "Tài khoản này chưa đăng ký cổng bệnh nhân. Hãy chọn Đăng ký tài khoản.",
};

function BrandPanel() {
  return (
    <section className="relative hidden min-w-0 overflow-hidden rounded-3xl bg-brand p-10 text-white lg:flex lg:flex-col lg:justify-between">
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-20 size-72 rounded-full bg-white/10" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-16 size-72 rounded-full bg-white/[0.07]" />
      <div className="relative">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold">
          <ShieldCheck size={14} aria-hidden="true" /> Cổng bệnh nhân an toàn
        </span>
        <h2 className="mt-6 text-3xl font-semibold leading-tight tracking-tight xl:text-4xl">Sổ khám nha khoa trong tầm tay bạn.</h2>
        <p className="mt-4 max-w-md text-sm leading-relaxed text-white/80 sm:text-base">
          Theo dõi lịch hẹn, toa thuốc, hóa đơn và hồ sơ điều trị của bạn tại phòng khám — mọi lúc, trên mọi thiết bị.
        </p>
      </div>
      <ul className="relative mt-10 space-y-4 text-sm">
        {[
          { icon: CalendarDays, title: "Đặt lịch chủ động", desc: "Chọn bác sĩ, ngày và khung giờ còn trống." },
          { icon: FileHeart, title: "Sổ khám đầy đủ", desc: "Bệnh sử, sơ đồ răng và toa thuốc đã phát hành." },
          { icon: ReceiptText, title: "Minh bạch chi phí", desc: "Xem hóa đơn và khoản còn lại bất cứ lúc nào." },
        ].map(({ icon: Icon, title, desc }) => (
          <li key={title} className="flex items-start gap-3 rounded-2xl bg-white/10 p-3.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/15"><Icon size={18} aria-hidden="true" /></span>
            <span className="min-w-0">
              <span className="block font-semibold">{title}</span>
              <span className="mt-0.5 block text-white/75">{desc}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PortalAuthOptions({ mode }: { mode: PortalAuthMode }) {
  const params = useSearchParams();
  const returnUrl = portalDestination(params.get("returnUrl"));
  const registering = mode === "register";
  const [byEmail, setByEmail] = useState(false);
  const errorCode = params.get("error") ?? "";
  const error = Object.hasOwn(errors, errorCode) ? errors[errorCode] : "";

  return (
    <div className="min-h-screen bg-slate-50/80 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/portal" className="inline-flex min-h-11 min-w-0 items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand text-white">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden="true"><path d="M12 2C8 2 5 5 5 9c0 3 2 5 2 8 0 2 1 4 3 4s2-2 2-4 1-4 3-4 3 2 3 4 1 2 2 2 1-2 1-4c0-3 2-5 2-8 0-4-3-7-7-7z" /></svg>
            </span>
            <span className="truncate">{SITE.name}</span>
          </Link>
          <Link href="/portal" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-brand">
            <ArrowLeft size={15} aria-hidden="true" /> Về trang chủ
          </Link>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-6 sm:px-6 sm:py-10 lg:grid-cols-[1.05fr_.95fr] lg:items-stretch lg:gap-10 lg:py-14">
        <BrandPanel />
        <section className="mx-auto flex w-full min-w-0 max-w-md flex-col justify-center" aria-label={registering ? "Đăng ký tài khoản" : "Đăng nhập sổ khám"}>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
            <p className="text-sm font-semibold text-brand">Cổng bệnh nhân</p>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
              {registering ? "Đăng ký tài khoản" : "Đăng nhập sổ khám"}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {registering
                ? "Tạo tài khoản bằng email hoặc tiếp tục với Google. Sau khi đăng ký, bạn tạo hồ sơ tại chi nhánh và có thể đặt lịch ngay."
                : byEmail
                  ? "Dùng email và mật khẩu đã đăng ký."
                  : "Dùng mã bệnh nhân trên phiếu khám và ngày sinh của bạn."}
            </p>
            {error && <p className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">{error}</p>}

            <div className="mt-5 space-y-4">
              {registering || byEmail
                ? <PatientCredentialsForm key={mode} mode={mode} returnUrl={returnUrl} />
                : <PatientRecordForm returnUrl={returnUrl} />}
              {!registering && (
                <button type="button" className="ui-button w-full" onClick={() => setByEmail(!byEmail)}>
                  {byEmail ? "Đăng nhập bằng mã bệnh nhân" : "Đăng nhập bằng email"}
                </button>
              )}
              <div className="flex items-center gap-3 text-xs font-medium text-slate-500">
                <span className="h-px flex-1 bg-slate-200" />
                <span>Hoặc tiếp tục với</span>
                <span className="h-px flex-1 bg-slate-200" />
              </div>
              <div className="w-full">
                <GooglePortalSignIn mode={registering ? "register" : "login"} returnUrl={returnUrl} />
              </div>
            </div>

            <div className="mt-5 space-y-1.5 border-t border-slate-100 pt-4 text-sm">
              <p className="text-slate-700">
                {registering ? "Đã có tài khoản? " : "Lần đầu sử dụng? "}
                <Link href={portalAuthPath(registering ? "login" : "register", returnUrl)} className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4">
                  {registering ? "Đăng nhập" : "Đăng ký tài khoản"}
                </Link>
              </p>
              {!registering && (
                <Link href={returnUrl === "/portal/booking" ? "/portal/activate?returnUrl=%2Fportal%2Fbooking" : "/portal/activate"}
                  className="inline-flex min-h-11 items-center font-medium text-brand hover:underline">
                  Dùng mã phòng khám cấp
                </Link>
              )}
            </div>
          </div>
          <p className="mt-4 text-center text-sm text-slate-600">
            <Link href="/portal#ho-tro" className="inline-flex min-h-11 items-center font-medium text-brand hover:underline">Cần hỗ trợ truy cập?</Link>
          </p>
        </section>
      </main>
    </div>
  );
}

export function PortalAuthPage({ mode }: { mode: PortalAuthMode }) {
  return <Suspense fallback={<AccessLoading />}><PortalAuthOptions mode={mode} /></Suspense>;
}
