import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, CalendarDays, ClipboardList, Clock, LifeBuoy, MapPin, Pill, Receipt, ShieldCheck, Smartphone, UserRoundPlus, Users } from "lucide-react";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: `Cổng bệnh nhân | ${SITE.name}`,
  description: "Đăng ký, đăng nhập và theo dõi lịch hẹn, toa thuốc trong sổ khám trực tuyến của phòng khám nha khoa."
};

const features = [
  { icon: CalendarDays, title: "Đặt lịch chủ động", desc: "Chọn bác sĩ, ngày và khung giờ còn trống. Theo dõi trạng thái xác nhận ngay trong cổng." },
  { icon: ClipboardList, title: "Sổ khám trực tuyến", desc: "Xem lịch hẹn, bệnh sử, sơ đồ răng và toa thuốc đã phát hành của bạn." },
  { icon: Pill, title: "Toa thuốc điện tử", desc: "Tra cứu tên thuốc, liều dùng và hướng dẫn của bác sĩ trong một nơi." },
  { icon: Receipt, title: "Hóa đơn minh bạch", desc: "Theo dõi chi phí điều trị và khoản còn lại cần thanh toán." },
  { icon: Users, title: "Quản lý nhiều hồ sơ", desc: "Quản lý hồ sơ của bản thân và người thân bằng mã liên kết do phòng khám cấp." },
  { icon: ShieldCheck, title: "Bảo mật dữ liệu", desc: "Mã liên kết một lần có hiệu lực 15 phút, đăng nhập Google hoặc OTP bảo vệ thông tin của bạn." },
];

const steps = [
  { num: "01", title: "Tạo tài khoản", desc: "Đăng ký bằng email hoặc tài khoản Google để mở cổng bệnh nhân." },
  { num: "02", title: "Tạo hồ sơ tại chi nhánh", desc: "Chọn chi nhánh, nhập số điện thoại và ngày sinh. Phòng khám xác minh khi bạn đến lần đầu." },
  { num: "03", title: "Đặt lịch & theo dõi", desc: "Gửi yêu cầu đặt lịch và theo dõi lịch hẹn, toa thuốc, hóa đơn tại chi nhánh." },
];

export default function PatientPortalLandingPage() {
  const supportItems = [
    SITE.address ? { icon: MapPin, text: SITE.address } : null,
    SITE.hours ? { icon: Clock, text: SITE.hours } : null,
  ].filter(Boolean) as Array<{ icon: typeof MapPin; text: string }>;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Link href="/portal" className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            <span className="grid size-10 place-items-center rounded-xl bg-brand text-white shadow-sm shadow-brand/20">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden="true"><path d="M12 2C8 2 5 5 5 9c0 3 2 5 2 8 0 2 1 4 3 4s2-2 2-4 1-4 3-4 3 2 3 4 1 2 2 2 1-2 1-4c0-3 2-5 2-8 0-4-3-7-7-7z"/></svg>
            </span>
            {SITE.name} <span className="hidden text-sm font-normal text-slate-500 sm:inline">Cổng bệnh nhân</span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex" aria-label="Điều hướng trang chủ">
            <a href="#tinh-nang" className="transition hover:text-brand">Tính năng</a>
            <a href="#bat-dau" className="transition hover:text-brand">Bắt đầu</a>
            <a href="#ho-tro" className="transition hover:text-brand">Hỗ trợ</a>
          </nav>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <Link href="/portal/login" className="hidden min-h-11 items-center px-2 text-sm font-semibold text-slate-600 transition hover:text-brand sm:inline-flex">Đăng nhập</Link>
            <Link href="/portal/register" className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-xl bg-brand px-3.5 text-sm font-semibold text-white transition hover:bg-brand-hover sm:px-4">
              <UserRoundPlus size={16} aria-hidden="true" /> Đăng ký
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="border-b border-slate-100 bg-brand-soft/50">
          <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-8 sm:py-20 lg:grid-cols-[1.02fr_.98fr] lg:items-center lg:gap-14">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-2 rounded-full border border-brand/15 bg-white px-3.5 py-1.5 text-xs font-semibold text-brand shadow-sm">
                <ShieldCheck size={14} aria-hidden="true" /> An toàn & bảo mật
              </span>
              <h1 className="mt-5 text-4xl font-bold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
                Sổ khám nha khoa<br />
                <span className="text-brand">trong tầm tay bạn.</span>
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-600 sm:text-lg">
                Xem lịch hẹn, tra cứu toa thuốc, theo dõi hóa đơn và chủ động đặt lịch khám — tất cả trên một cổng bệnh nhân duy nhất.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/portal/register" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand px-6 text-sm font-semibold text-white shadow-md shadow-brand/20 transition hover:bg-brand-hover sm:text-base">
                  <UserRoundPlus size={18} aria-hidden="true" /> Tạo tài khoản
                </Link>
                <Link href="/portal/login" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-700 transition hover:border-brand/50 hover:text-brand sm:text-base">
                  Đã có tài khoản <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </div>
              <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
                <li className="flex items-center gap-2"><Smartphone size={16} className="text-brand" aria-hidden="true" /> Dùng tốt trên điện thoại</li>
                <li className="flex items-center gap-2"><ShieldCheck size={16} className="text-brand" aria-hidden="true" /> Đăng nhập email, Google hoặc OTP</li>
              </ul>
            </div>
            <div className="relative min-w-0">
              <div className="overflow-hidden rounded-3xl border border-white/70 bg-white p-2 shadow-xl shadow-slate-900/10">
                <div className="aspect-[4/3] overflow-hidden rounded-2xl">
                  <img src="/images/landing/dental-consultation.webp" alt="Tư vấn khám nha khoa cùng bác sĩ" className="h-full w-full object-cover" />
                </div>
              </div>
              <div className="absolute bottom-4 left-4 right-4 rounded-2xl border border-slate-100 bg-white/95 p-3.5 shadow-lg backdrop-blur sm:bottom-6 sm:right-auto sm:left-6 sm:max-w-xs">
                <div className="flex items-center gap-3">
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                    <CalendarDays size={19} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">Lịch hẹn tiếp theo</p>
                    <p className="mt-0.5 text-xs text-slate-600">Theo dõi trạng thái ngay trong cổng</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="tinh-nang" className="py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">Tính năng</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Mọi thứ bạn cần trong một cổng</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">Thiết kế gọn gàng, ưu tiên điện thoại để bạn xem nhanh trên đường đến phòng khám.</p>
            </div>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {features.map(({ icon: Icon, title, desc }) => (
                <div key={title} className="rounded-2xl border border-slate-200 bg-white p-6 transition hover:-translate-y-0.5 hover:border-brand/30 hover:shadow-md">
                  <div className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand">
                    <Icon size={21} strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold tracking-tight text-slate-900">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="bat-dau" className="border-y border-slate-100 bg-slate-50/70 py-16 sm:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">Bắt đầu</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">3 bước đơn giản</h2>
            </div>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {steps.map((step) => (
                <div key={step.num} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <span className="text-4xl font-bold text-brand/15">{step.num}</span>
                  <h3 className="mt-2 text-lg font-semibold tracking-tight text-slate-900">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="ho-tro" className="py-16 sm:py-24">
          <div className="mx-auto max-w-5xl px-4 sm:px-8">
            <div className="rounded-3xl border border-brand/15 bg-brand-soft/60 p-6 sm:p-10">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-brand text-white">
                  <LifeBuoy size={22} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-2xl font-bold tracking-tight text-slate-900">Cần hỗ trợ?</h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">
                    Liên hệ phòng khám đã cấp mã nếu mã hết hạn hoặc bạn cần thu hồi quyền truy cập. Hãy giữ mã riêng và đăng xuất khi dùng thiết bị chung.
                  </p>
                  {supportItems.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
                      {supportItems.map(({ icon: Icon, text }) => (
                        <span key={text} className="flex items-center gap-2"><Icon size={15} className="text-brand" aria-hidden="true" /> {text}</span>
                      ))}
                    </div>
                  )}
                  {SITE.hotline && <a className="mt-3 inline-block font-semibold text-brand underline" href={`tel:${SITE.hotline}`}>{SITE.hotline}</a>}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-brand-hover/30 bg-brand py-14 sm:py-20">
          <div className="mx-auto max-w-4xl px-4 text-center sm:px-8">
            <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">Bắt đầu chăm sóc nụ cười của bạn</h2>
            <p className="mt-3 text-base leading-relaxed text-white/80 sm:text-lg">Tạo tài khoản cổng bệnh nhân và theo dõi lịch hẹn, toa thuốc trên sổ khám trực tuyến.</p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link href="/portal/register" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-6 text-sm font-semibold text-brand transition hover:bg-slate-100 sm:text-base">
                <UserRoundPlus size={18} aria-hidden="true" /> Tạo tài khoản
              </Link>
              <Link href="/portal/login" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/30 px-6 text-sm font-semibold text-white transition hover:bg-white/10 sm:text-base">
                Đăng nhập
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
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
