import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, CalendarDays, ClipboardList, UserRoundPlus, LifeBuoy } from "lucide-react";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: `Cổng bệnh nhân | ${SITE.name}`,
  description: "Đăng ký, đăng nhập và theo dõi lịch hẹn, toa thuốc trong sổ khám trực tuyến của phòng khám nha khoa."
};

const steps = [
  { title: "Đăng ký tài khoản", detail: "Dùng email hoặc tài khoản Google để tạo tài khoản cổng bệnh nhân." },
  { title: "Tạo hồ sơ tại chi nhánh", detail: "Chọn chi nhánh, nhập số điện thoại và ngày sinh. Phòng khám xác minh khi bạn đến lần đầu." },
  { title: "Theo dõi lịch hẹn và toa thuốc", detail: "Bạn có thể xem thông tin và gửi yêu cầu đặt lịch tại chi nhánh bạn đã chọn." },
];

export default function PatientPortalLandingPage() {
  return (
    <div className="min-h-screen bg-white">
      <a href="#noi-dung" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-30 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-brand">
        Chuyển đến nội dung
      </a>
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <Link href="/portal" className="inline-flex min-h-11 items-center text-lg font-semibold tracking-tight">{SITE.name}</Link>
          <nav aria-label="Cổng bệnh nhân" className="order-last flex w-full flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600 sm:order-none sm:w-auto">
            <a href="#kich-hoat" className="inline-flex min-h-11 items-center hover:text-brand">Các bước bắt đầu</a>
            <a href="#ho-tro" className="inline-flex min-h-11 items-center hover:text-brand">Hỗ trợ</a>
          </nav>
          <Link href="/portal/dashboard" className="ui-button">Vào sổ khám <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </header>

      <main id="noi-dung" tabIndex={-1}>
        <section aria-labelledby="portal-title" className="mx-auto grid max-w-6xl items-center gap-8 px-5 py-12 sm:px-8 sm:py-20 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
          <div>
            <p className="mb-3 text-sm font-semibold text-brand">Cổng bệnh nhân</p>
            <h1 id="portal-title" className="max-w-xl text-4xl font-semibold leading-tight tracking-tight text-slate-900 sm:text-6xl">
              Sổ khám nha khoa của bạn
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-600 sm:text-lg">
              Xem lịch hẹn, tra cứu toa thuốc đã phát hành và gửi yêu cầu đặt lịch tại nơi bạn đăng ký khám.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href="/portal/register" className="ui-button-primary"><UserRoundPlus size={18} aria-hidden="true" /> Đăng ký tài khoản</Link>
              <Link href="/portal/login" className="ui-button">Đăng nhập</Link>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 sm:p-7">
            <h2 className="text-lg font-semibold">Trong sổ khám</h2>
            <ul className="mt-2 divide-y divide-slate-200">
              <li className="flex items-start gap-4 py-4">
                <CalendarDays className="mt-1 shrink-0 text-brand" size={22} aria-hidden="true" />
                <div>
                  <h3 className="font-semibold">Lịch hẹn</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">Chọn bác sĩ, chọn lịch trống và xem trạng thái xác nhận.</p>
                </div>
              </li>
              <li className="flex items-start gap-4 pt-4">
                <ClipboardList className="mt-1 shrink-0 text-brand" size={22} aria-hidden="true" />
                <div>
                  <h3 className="font-semibold">Toa thuốc</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">Xem tên thuốc, liều dùng và hướng dẫn của bác sĩ.</p>
                </div>
              </li>
            </ul>
          </div>
        </section>

        <section id="kich-hoat" aria-labelledby="activation-title" className="border-t border-slate-200">
          <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
            <h2 id="activation-title" className="text-2xl font-semibold tracking-tight">Bắt đầu sử dụng sổ khám</h2>
            <ol className="mt-6 grid list-decimal gap-5 pl-6 marker:font-semibold marker:text-brand md:grid-cols-3 md:gap-10">
              {steps.map((step) => (
                <li key={step.title} className="pl-1">
                  <h3 className="font-semibold">{step.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{step.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="ho-tro" aria-labelledby="help-title" className="border-y border-slate-200 bg-slate-50">
          <div className="mx-auto flex max-w-6xl items-start gap-4 px-5 py-8 sm:px-8">
            <LifeBuoy size={22} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
            <div>
              <h2 id="help-title" className="text-lg font-semibold">Cần hỗ trợ?</h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                Liên hệ phòng khám đã cấp mã nếu mã hết hạn hoặc bạn cần thu hồi quyền truy cập. Hãy giữ mã riêng và đăng xuất khi dùng thiết bị chung.
              </p>
              {SITE.hotline && <a className="mt-2 inline-block font-medium text-brand underline" href={`tel:${SITE.hotline}`}>{SITE.hotline}</a>}
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-slate-600 sm:px-8">
        <span>{SITE.name}</span>
        <Link href="/login" className="inline-flex min-h-11 items-center font-medium text-brand hover:underline">Đăng nhập nhân viên</Link>
      </footer>
    </div>
  );
}
