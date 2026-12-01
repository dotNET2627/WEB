import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  CalendarDays,
  ClipboardPlus,
  Cross,
  Droplets,
  Layers,
  Plus,
  ScanLine,
  Smile,
  Sparkles,
} from "lucide-react";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: `${SITE.name} | Phòng khám nha khoa`,
  description: "Tìm hiểu các dịch vụ nha khoa, gửi yêu cầu đặt lịch khám và theo dõi lịch hẹn trên cổng bệnh nhân Dental Care.",
};

const sections = [
  { label: "Dịch vụ", href: "#dich-vu" },
  { label: "Quy trình khám", href: "#quy-trinh" },
  { label: "Hỏi đáp", href: "#hoi-dap" },
];

const services = [
  { icon: ClipboardPlus, name: "Khám tổng quát", description: "Kiểm tra tình trạng răng, nướu và trao đổi với bác sĩ về nhu cầu của bạn." },
  { icon: Droplets, name: "Vệ sinh và nha chu", description: "Cạo vôi, đánh bóng và thăm khám các vấn đề về nướu." },
  { icon: Layers, name: "Hàn trám", description: "Trao đổi về phương án phục hồi răng bị sâu, mẻ hoặc mất mô răng." },
  { icon: ScanLine, name: "Điều trị tủy", description: "Thăm khám và đánh giá lựa chọn điều trị khi răng có vấn đề về tủy." },
  { icon: Cross, name: "Phục hình và implant", description: "Tìm hiểu các lựa chọn mão răng, phục hình răng mất và implant." },
  { icon: Sparkles, name: "Chỉnh nha", description: "Đánh giá khớp cắn và trao đổi về phương án chỉnh nha phù hợp." },
];

const visitSteps = [
  { title: "Gửi yêu cầu đặt lịch", description: "Vào cổng bệnh nhân để chọn bác sĩ và khung giờ còn trống. Theo dõi trạng thái hẹn sau khi gửi yêu cầu." },
  { title: "Khám và trao đổi với bác sĩ", description: "Chia sẻ điều bạn đang lo lắng và thông tin sức khỏe liên quan. Bác sĩ trao đổi với bạn về tình trạng răng miệng, phương án và chi phí dự kiến." },
  { title: "Theo dõi sau buổi khám", description: "Xem lại lịch hẹn, toa thuốc đã phát hành và gửi yêu cầu tái khám trên sổ khám trực tuyến." },
];

export default function HomePage() {
  return (
    <div className="bg-white text-slate-900">
      <a href="#noi-dung" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-30 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-brand">
        Chuyển đến nội dung
      </a>
      <header className="border-b border-slate-200">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 px-5 sm:px-8 lg:flex-nowrap">
          <Link href="/" className="inline-flex min-h-16 items-center gap-2.5 text-lg font-semibold tracking-tight">
            <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-brand text-white">
              <Smile size={22} strokeWidth={1.7} aria-hidden="true" />
            </span>
            {SITE.name}
          </Link>
          <nav aria-label="Điều hướng trang chủ" className="order-last flex w-full items-center justify-between gap-x-3 border-t border-slate-100 py-1 text-sm font-medium text-slate-700 sm:justify-center sm:gap-x-9 lg:order-none lg:w-auto lg:border-t-0">
            {sections.map(({ href, label }) => (
              <a key={href} href={href} className="inline-flex min-h-11 items-center hover:text-brand hover:underline hover:underline-offset-4">
                {label}
              </a>
            ))}
          </nav>
          <Link href="/portal" className="ui-button">Cổng bệnh nhân</Link>
        </div>
      </header>

      <main id="noi-dung" tabIndex={-1}>
        <section aria-labelledby="home-title" className="mx-auto grid max-w-7xl items-center gap-8 px-5 pb-12 pt-10 sm:gap-10 sm:px-8 sm:py-14 lg:min-h-[calc(100svh-65px)] lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-12 lg:py-16 xl:gap-16">
          <div>
            <p className="mb-4 text-sm font-semibold text-brand sm:text-base">Phòng khám nha khoa</p>
            <h1 id="home-title" className="text-[2.5rem] font-semibold leading-[1.04] tracking-[-0.05em] sm:text-[3.65rem] lg:text-[clamp(3.75rem,5vw,4.5rem)]">
              An tâm từ lần <span className="block text-brand">khám đầu tiên.</span>
            </h1>
            <p className="mt-5 max-w-md text-base leading-relaxed text-slate-600 sm:text-lg">
              Đặt lịch, trao đổi với bác sĩ về phương án chăm sóc răng miệng và theo dõi lịch hẹn trên sổ khám trực tuyến.
            </p>
            <div className="mt-7 flex flex-wrap gap-3 sm:mt-8">
              <Link href="/portal/booking" className="ui-button-primary min-h-12 px-5">
                <CalendarDays size={18} aria-hidden="true" />
                Đặt lịch khám
              </Link>
              <a href="#dich-vu" className="ui-button min-h-12 px-5">Xem dịch vụ</a>
            </div>
          </div>

          <figure className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-brand-soft sm:aspect-[7/5] lg:aspect-[5/4]">
            <Image
              src="/images/landing/dental-consultation.webp"
              alt="Minh họa bác sĩ nha khoa trao đổi với bệnh nhân bằng mô hình răng"
              fill
              preload
              sizes="(min-width: 1280px) 640px, (min-width: 1024px) 52vw, (min-width: 640px) calc(100vw - 64px), calc(100vw - 40px)"
              className="object-cover"
            />
            <figcaption className="absolute bottom-3 left-3 rounded-md bg-white/95 px-3 py-1.5 text-xs text-slate-700">
              Ảnh minh họa
            </figcaption>
          </figure>
        </section>

        <section id="dich-vu" aria-labelledby="services-title" className="scroll-mt-6 border-y border-slate-200 bg-[#f6f9f8]">
          <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
            <div className="mb-7 sm:mb-9">
              <h2 id="services-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">Dịch vụ nha khoa</h2>
              <p className="mt-3 max-w-2xl leading-relaxed text-slate-600">
                Từ kiểm tra định kỳ đến tư vấn phục hình, hãy chọn nhóm dịch vụ bạn muốn trao đổi khi đặt lịch.
              </p>
            </div>
            <ul className="grid gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 sm:grid-cols-2 lg:grid-cols-3">
              {services.map(({ icon: Icon, name, description }) => (
                <li key={name} className="flex items-start gap-4 bg-white p-5 sm:p-6">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                    <Icon size={21} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold">{name}</h3>
                    <p className="mt-1 leading-relaxed text-slate-600">{description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="quy-trinh" aria-labelledby="visit-title" className="mx-auto grid max-w-7xl scroll-mt-6 gap-7 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          <div>
            <h2 id="visit-title" className="max-w-sm text-3xl font-semibold tracking-tight sm:text-4xl">Một buổi khám diễn ra thế nào?</h2>
            <Link href="/portal" className="mt-3 inline-flex min-h-11 items-center font-semibold text-brand underline decoration-brand/40 underline-offset-4 hover:text-brand-hover">
              Tìm hiểu về sổ khám trực tuyến
            </Link>
          </div>
          <ol className="divide-y divide-slate-200 border-y border-slate-200">
            {visitSteps.map(({ title, description }, index) => (
              <li key={title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-4 py-5 sm:gap-5">
                <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-brand-soft text-sm font-semibold text-brand">
                  {index + 1}
                </span>
                <div>
                  <h3 className="text-lg font-semibold">{title}</h3>
                  <p className="mt-1 leading-relaxed text-slate-600">{description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section id="hoi-dap" aria-labelledby="faq-title" className="scroll-mt-6 border-t border-slate-200 bg-[#f6f9f8]">
          <div className="mx-auto grid max-w-7xl gap-7 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
            <h2 id="faq-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">Câu hỏi thường gặp</h2>
            <div className="divide-y divide-slate-200 border-y border-slate-200">
              <details className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold [&::-webkit-details-marker]:hidden">
                  Tôi đặt lịch trực tuyến như thế nào?
                  <Plus size={20} className="shrink-0 text-brand group-open:rotate-45" aria-hidden="true" />
                </summary>
                <p className="pb-5 pr-7 leading-relaxed text-slate-600">
                  Vào <Link className="font-medium text-brand underline underline-offset-4" href="/portal/booking">trang đặt lịch</Link> và đăng nhập cổng bệnh nhân. Sau đó chọn bác sĩ, khung giờ còn trống và gửi yêu cầu để phòng khám xác nhận.
                </p>
              </details>
              <details className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold [&::-webkit-details-marker]:hidden">
                  Tôi làm gì nếu chưa có tài khoản bệnh nhân?
                  <Plus size={20} className="shrink-0 text-brand group-open:rotate-45" aria-hidden="true" />
                </summary>
                <p className="pb-5 pr-7 leading-relaxed text-slate-600">
                  Mở <Link className="font-medium text-brand underline underline-offset-4" href="/portal/register">trang đăng ký</Link> và tạo tài khoản bằng email hoặc Google, Microsoft. Sau đó dùng mã do phòng khám cấp để liên kết hồ sơ.
                </p>
              </details>
              <details className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 font-semibold [&::-webkit-details-marker]:hidden">
                  Tôi biết chi phí điều trị khi nào?
                  <Plus size={20} className="shrink-0 text-brand group-open:rotate-45" aria-hidden="true" />
                </summary>
                <p className="pb-5 pr-7 leading-relaxed text-slate-600">
                  Hãy trao đổi về các hạng mục và chi phí dự kiến trong buổi khám. Mức phí sẽ phụ thuộc vào dịch vụ và phương án được thống nhất cho hồ sơ của bạn.
                </p>
              </details>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-8 gap-y-2 px-5 py-6 sm:px-8">
          <Link href="/" className="inline-flex min-h-11 items-center font-semibold tracking-tight">{SITE.name}</Link>
          {(SITE.address || SITE.hours || SITE.hotline) && (
            <address className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm not-italic text-slate-600">
              {SITE.address && <span>{SITE.address}</span>}
              {SITE.hours && <span>{SITE.hours}</span>}
              {SITE.hotline && <a className="text-brand underline underline-offset-4" href={`tel:${SITE.hotline}`}>{SITE.hotline}</a>}
            </address>
          )}
          <nav aria-label="Các cổng truy cập" className="flex flex-wrap gap-x-5 text-sm font-medium text-brand">
            <Link href="/portal" className="inline-flex min-h-11 items-center hover:underline hover:underline-offset-4">Cổng bệnh nhân</Link>
            <Link href="/login" className="inline-flex min-h-11 items-center hover:underline hover:underline-offset-4">Đăng nhập nhân viên</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
