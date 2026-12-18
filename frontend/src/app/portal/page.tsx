import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, CalendarDays, ClipboardList, UserRoundPlus, LifeBuoy, ShieldCheck, Smartphone, Bell, Star, Users, Clock, MapPin } from "lucide-react";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: `Cổng bệnh nhân | ${SITE.name}`,
  description: "Đăng ký, đăng nhập và theo dõi lịch hẹn, toa thuốc trong sổ khám trực tuyến của phòng khám nha khoa."
};

export default function PatientPortalLandingPage() {
  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <Link href="/portal" className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap text-xl font-bold tracking-tight text-slate-900">
            <span className="grid size-10 place-items-center rounded-xl bg-brand text-white">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden="true"><path d="M12 2C8 2 5 5 5 9c0 3 2 5 2 8 0 2 1 4 3 4s2-2 2-4 1-4 3-4 3 2 3 4 1 2 2 2 1-2 1-4c0-3 2-5 2-8 0-4-3-7-7-7z"/></svg>
            </span>
            {SITE.name} <span className="hidden text-sm font-normal text-slate-500 sm:inline">Cổng bệnh nhân</span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <a href="#tinh-nang" className="whitespace-nowrap transition hover:text-brand">Tính năng</a>
            <a href="#bat-dau" className="whitespace-nowrap transition hover:text-brand">Bắt đầu</a>
            <a href="#ho-tro" className="whitespace-nowrap transition hover:text-brand">Hỗ trợ</a>
          </nav>
          <div className="flex shrink-0 items-center gap-3">
            <Link href="/portal/login" className="hidden text-sm font-medium text-slate-600 transition hover:text-brand sm:block">Đăng nhập</Link>
            <Link href="/portal/register" className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-hover">
              <UserRoundPlus size={16} aria-hidden="true" /> Đăng ký
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden bg-gradient-to-br from-brand-soft via-white to-white">
          <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-2 lg:items-center lg:gap-16">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-brand/20 bg-white px-4 py-1.5 text-sm font-medium text-brand">
                <ShieldCheck size={14} aria-hidden="true" /> An toàn & bảo mật
              </span>
              <h1 className="mt-6 text-4xl font-bold leading-tight tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
                Sổ khám nha khoa<br />
                <span className="text-brand">trong tầm tay bạn.</span>
              </h1>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-slate-600">
                Xem lịch hẹn, tra cứu toa thuốc đã phát hành, gửi yêu cầu đặt lịch và theo dõi tiến trình điều trị — tất cả trên một cổng bệnh nhân duy nhất.
              </p>
              <div className="mt-8 flex flex-wrap gap-4">
                <Link href="/portal/register" className="inline-flex items-center gap-2 rounded-full bg-brand px-7 py-3.5 text-base font-semibold text-white shadow-lg shadow-brand/25 transition hover:bg-brand-hover">
                  <UserRoundPlus size={18} aria-hidden="true" /> Tạo tài khoản
                </Link>
                <Link href="/portal/login" className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-7 py-3.5 text-base font-semibold text-slate-700 transition hover:border-brand hover:text-brand">
                  Đã có tài khoản <ArrowRight size={18} aria-hidden="true" />
                </Link>
              </div>
            </div>
            <div className="relative">
              <div className="relative aspect-[4/3] overflow-hidden rounded-3xl shadow-2xl">
                <img src="/images/landing/dental-consultation.webp" alt="Sổ khám trực tuyến" className="h-full w-full object-cover" />
              </div>
              <div className="absolute -bottom-4 -right-4 rounded-2xl bg-white p-4 shadow-xl">
                <div className="flex items-center gap-3">
                  <div className="grid size-12 place-items-center rounded-xl bg-brand-soft text-brand">
                    <CalendarDays size={22} aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Lịch hẹn tiếp theo</p>
                    <p className="text-xs text-slate-500">12/12 · 09:30 · Khám tổng quát</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="tinh-nang" className="bg-white py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-widest text-brand">Tính năng</p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Mọi thứ bạn cần trong một cổng</h2>
            </div>
            <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { icon: CalendarDays, title: "Đặt lịch khám", desc: "Chọn bác sĩ, khung giờ trống và gửi yêu cầu đặt lịch. Theo dõi trạng thái xác nhận." },
                { icon: ClipboardList, title: "Toa thuốc điện tử", desc: "Xem tên thuốc, liều dùng và hướng dẫn của bác sĩ đã phát hành." },
                { icon: Bell, title: "Nhắc nhở tự động", desc: "Nhận thông báo về lịch hẹn sắp tới và toa thuốc mới." },
                { icon: ShieldCheck, title: "Bảo mật dữ liệu", desc: "Mã liên kết hồ sơ một lần, hiệu lực 15 phút, bảo vệ thông tin cá nhân." },
                { icon: Smartphone, title: "Truy cập mọi nơi", desc: "Sử dụng trên điện thoại, máy tính bảng hoặc máy tính — mọi lúc mọi nơi." },
                { icon: Star, title: "Theo dõi điều trị", desc: "Xem lịch sử khám, kế hoạch điều trị và tiến trình chăm sóc răng miệng." },
              ].map(({ icon: Icon, title, desc }) => (
                <div key={title} className="rounded-2xl border border-slate-200 bg-slate-50 p-8 transition hover:border-brand/30 hover:shadow-md">
                  <div className="grid size-12 place-items-center rounded-xl bg-brand-soft text-brand">
                    <Icon size={24} strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 text-lg font-semibold text-slate-900">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Steps */}
        <section id="bat-dau" className="bg-slate-50 py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-widest text-brand">Bắt đầu</p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">3 bước đơn giản</h2>
            </div>
            <div className="mt-16 grid gap-8 md:grid-cols-3">
              {[
                { num: "01", title: "Đăng ký tài khoản", desc: "Dùng email hoặc tài khoản Google để tạo tài khoản cổng bệnh nhân." },
                { num: "02", title: "Tạo hồ sơ tại chi nhánh", desc: "Chọn chi nhánh, nhập số điện thoại và ngày sinh. Phòng khám xác minh khi bạn đến lần đầu." },
                { num: "03", title: "Theo dõi & đặt lịch", desc: "Xem thông tin, gửi yêu cầu đặt lịch và theo dõi lịch hẹn tại chi nhánh đã chọn." },
              ].map((step) => (
                <div key={step.num} className="relative rounded-2xl bg-white p-8 shadow-sm">
                  <span className="text-5xl font-bold text-brand/10">{step.num}</span>
                  <h3 className="mt-2 text-lg font-semibold text-slate-900">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Support */}
        <section id="ho-tro" className="bg-white py-20 sm:py-28">
          <div className="mx-auto max-w-4xl px-5 sm:px-8">
            <div className="rounded-3xl bg-brand-soft p-8 sm:p-12">
              <div className="flex items-start gap-4">
                <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand text-white">
                  <LifeBuoy size={24} aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-slate-900">Cần hỗ trợ?</h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Liên hệ phòng khám đã cấp mã nếu mã hết hạn hoặc bạn cần thu hồi quyền truy cập. Hãy giữ mã riêng và đăng xuất khi dùng thiết bị chung.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-4 text-sm text-slate-600">
                    <span className="flex items-center gap-2"><MapPin size={14} className="text-brand" aria-hidden="true" /> 123 Nguyễn Huệ, Q1, TP.HCM</span>
                    <span className="flex items-center gap-2"><Clock size={14} className="text-brand" aria-hidden="true" /> 8:00 - 20:00, T2-CN</span>
                  </div>
                  {SITE.hotline && <a className="mt-3 inline-block font-medium text-brand underline" href={`tel:${SITE.hotline}`}>{SITE.hotline}</a>}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="bg-brand py-20 sm:py-24">
          <div className="mx-auto max-w-4xl px-5 text-center sm:px-8">
            <h2 className="text-3xl font-bold text-white sm:text-4xl">Bắt đầu chăm sóc nụ cười của bạn</h2>
            <p className="mt-4 text-lg text-white/80">Tạo tài khoản cổng bệnh nhân và theo dõi lịch hẹn, toa thuốc trên sổ khám trực tuyến.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link href="/portal/register" className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-base font-semibold text-brand transition hover:bg-slate-100">
                <UserRoundPlus size={18} aria-hidden="true" /> Tạo tài khoản
              </Link>
              <Link href="/portal/login" className="inline-flex items-center gap-2 rounded-full border border-white/30 px-7 py-3.5 text-base font-semibold text-white transition hover:bg-white/10">
                Đăng nhập
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-12">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <Link href="/portal" className="inline-flex items-center gap-2.5 text-lg font-bold text-slate-900">
              <span className="grid size-9 place-items-center rounded-xl bg-brand text-white"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden="true"><path d="M12 2C8 2 5 5 5 9c0 3 2 5 2 8 0 2 1 4 3 4s2-2 2-4 1-4 3-4 3 2 3 4 1 2 2 2 1-2 1-4c0-3 2-5 2-8 0-4-3-7-7-7z"/></svg></span>
              {SITE.name}
            </Link>
            <p className="text-sm text-slate-500">© {new Date().getFullYear()} {SITE.name}. Tất cả quyền được bảo lưu.</p>
            <Link href="/dental/login" className="text-sm font-medium text-brand hover:underline">Đăng nhập nhân viên</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}