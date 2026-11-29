import Link from "next/link";
import { ArrowRight, CalendarDays, ClipboardList, KeyRound, LifeBuoy } from "lucide-react";
import { SITE } from "@/config/site";

const steps = [
  { title: "Nhận mã tại phòng khám", detail: "Nhân viên xác minh danh tính và cấp mã cho hồ sơ của bạn." },
  { title: "Kích hoạt trong 15 phút", detail: "Mở liên kết đã nhận hoặc nhập mã một lần trên cổng bệnh nhân." },
  { title: "Theo dõi lịch hẹn và toa thuốc", detail: "Bạn có thể xem thông tin và gửi yêu cầu đặt lịch tại chi nhánh đã cấp mã." },
];

export default function PatientPortalLandingPage() {
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <Link href="/portal" className="text-lg font-semibold tracking-tight">{SITE.name}</Link>
          <nav aria-label="Cổng bệnh nhân" className="order-last flex w-full flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600 sm:order-none sm:w-auto">
            <a href="#kich-hoat" className="py-2 hover:text-brand">Cách kích hoạt</a>
            <a href="#ho-tro" className="py-2 hover:text-brand">Hỗ trợ</a>
          </nav>
          <Link href="/portal/dashboard" className="ui-button">Vào sổ khám <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </header>

      <main id="noi-dung">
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
              <Link href="/portal/activate" className="ui-button-primary"><KeyRound size={18} aria-hidden="true" /> Nhập mã kích hoạt</Link>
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
            <h2 id="activation-title" className="text-2xl font-semibold tracking-tight">Kích hoạt hồ sơ</h2>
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
        <Link href="/login" className="font-medium text-brand hover:underline">Đăng nhập nhân viên</Link>
      </footer>
    </div>
  );
}
