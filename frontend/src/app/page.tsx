import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  CalendarDays,
  ClipboardList,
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

const description = "Tìm hiểu các dịch vụ nha khoa, gửi yêu cầu đặt lịch khám và theo dõi lịch hẹn trên cổng bệnh nhân Dental Care.";

export const metadata: Metadata = {
  title: `${SITE.name} | Phòng khám nha khoa`,
  description,
  openGraph: {
    type: "website",
    locale: "vi_VN",
    title: `${SITE.name} | Phòng khám nha khoa`,
    description,
    images: [{ url: "/images/landing/dental-consultation.webp", width: 1200, height: 900, alt: "Bác sĩ nha khoa trao đổi với bệnh nhân" }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE.name} | Phòng khám nha khoa`,
    description,
    images: ["/images/landing/dental-consultation.webp"],
  },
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
  { title: "Yêu cầu đặt lịch khám", description: "Vào cổng bệnh nhân để chọn bác sĩ và khung giờ còn trống. Theo dõi trạng thái hẹn sau khi gửi yêu cầu." },
  { title: "Buổi khám và tư vấn điều trị", description: "Chia sẻ điều bạn đang lo lắng và thông tin sức khỏe liên quan. Bác sĩ trao đổi với bạn về tình trạng răng miệng, phương án và chi phí dự kiến." },
  { title: "Sổ khám sau buổi hẹn", description: "Xem lại lịch hẹn, toa thuốc đã phát hành và gửi yêu cầu tái khám trên sổ khám trực tuyến." },
];

const visitStepIcons = [CalendarDays, ClipboardPlus, ClipboardList];

const faqs = [
  {
    question: "Tôi đặt lịch trực tuyến như thế nào?",
    answer: <>Vào <Link className="font-medium text-brand underline underline-offset-4" href="/portal/booking">trang đặt lịch</Link> và đăng nhập cổng bệnh nhân. Sau đó chọn bác sĩ, khung giờ còn trống và gửi yêu cầu để phòng khám xác nhận.</>,
  },
  {
    question: "Tôi làm gì nếu chưa có tài khoản bệnh nhân?",
    answer: <>Mở <Link className="font-medium text-brand underline underline-offset-4" href="/portal/register">trang đăng ký</Link> và tạo tài khoản bằng email hoặc Google. Sau đó dùng mã do phòng khám cấp để liên kết hồ sơ.</>,
  },
  {
    question: "Tôi biết chi phí điều trị khi nào?",
    answer: <>Hãy trao đổi về các hạng mục và chi phí dự kiến trong buổi khám. Mức phí sẽ phụ thuộc vào dịch vụ và phương án được thống nhất cho hồ sơ của bạn.</>,
  },
  {
    question: "Tôi xem lại lịch hẹn và toa thuốc ở đâu?",
    answer: <>Sau khi liên kết hồ sơ, mở <Link className="font-medium text-brand underline underline-offset-4" href="/portal/dashboard">sổ khám trực tuyến</Link> để xem lịch hẹn và toa thuốc đã phát hành.</>,
  },
  {
    question: "Sổ khám trực tuyến hiển thị những gì?",
    answer: <>Lịch hẹn, trạng thái xác nhận, toa thuốc đã phát hành và yêu cầu tái khám của hồ sơ đã liên kết.</>,
  },
  {
    question: "Mã liên kết hồ sơ dùng được bao lâu?",
    answer: <>Mỗi mã có hiệu lực 15 phút và chỉ dùng được một lần. Khi cần mã mới, bạn liên hệ phòng khám để được cấp lại.</>,
  },
  {
    question: "Tôi cần hỗ trợ truy cập thì liên hệ ai?",
    answer: <>Xem phần <Link className="font-medium text-brand underline underline-offset-4" href="/portal#ho-tro">hỗ trợ truy cập</Link> trên cổng bệnh nhân để biết cách nhận mã liên kết hồ sơ từ phòng khám.</>,
  },
];

function BookingMock() {
  return (
    <svg viewBox="0 0 1200 240" role="img" aria-label="Minh họa sổ khám trực tuyến với lịch hẹn đã xác nhận và toa thuốc đã phát hành" className="h-auto w-full">
      <rect width="1200" height="240" rx="20" fill="#F6F9F8" />
      <rect x="16" y="16" width="1168" height="208" rx="14" fill="#FFFFFF" stroke="#D9DEE3" />
      <circle cx="48" cy="52" r="12" fill="#EAF5F3" />
      <circle cx="48" cy="52" r="5" fill="#0E6B6B" />
      <text x="70" y="48" fontSize="20" fontWeight="600" fill="#1B2430">Sổ khám trực tuyến</text>
      <text x="70" y="70" fontSize="12" fill="#4B5563">Cổng bệnh nhân</text>
      <text x="70" y="130" fontSize="13" fill="#4B5563">Lịch hẹn, trạng thái xác nhận</text>
      <text x="70" y="152" fontSize="13" fill="#4B5563">và toa thuốc đã phát hành.</text>
      <text x="70" y="190" fontSize="13" fontWeight="600" fill="#0E6B6B">Mở sổ khám</text>
      <rect x="360" y="40" width="792" height="66" rx="10" fill="#F6F9F8" />
      <text x="384" y="70" fontSize="17" fontWeight="600" fill="#1B2430">12/12 · 09:30</text>
      <text x="384" y="92" fontSize="13" fill="#4B5563">Khám tổng quát · Bác sĩ điều trị</text>
      <rect x="1000" y="62" width="128" height="28" rx="14" fill="#E3F1E8" />
      <text x="1064" y="81" fontSize="12" fontWeight="600" textAnchor="middle" fill="#1B6B3A">Đã xác nhận</text>
      <rect x="360" y="122" width="792" height="66" rx="10" fill="#F6F9F8" />
      <text x="384" y="152" fontSize="17" fontWeight="600" fill="#1B2430">Toa thuốc</text>
      <text x="384" y="174" fontSize="13" fill="#4B5563">Đã phát hành · Xem chi tiết trong sổ khám</text>
    </svg>
  );
}

function VisitMock() {
  const rows = [
    { x: 80, title: "Đặt lịch", detail: "Chọn bác sĩ và giờ trống" },
    { x: 440, title: "Khám", detail: "Trao đổi phương án điều trị" },
    { x: 800, title: "Theo dõi", detail: "Lịch hẹn và toa thuốc" },
  ];
  return (
    <svg viewBox="0 0 1200 220" role="img" aria-label="Sơ đồ ba bước: đặt lịch, khám và theo dõi trên sổ khám trực tuyến" className="h-auto w-full">
      <rect width="1200" height="220" rx="20" fill="#F6F9F8" />
      <rect x="16" y="16" width="1168" height="188" rx="14" fill="#FFFFFF" stroke="#D9DEE3" />
      <line x1="112" y1="88" x2="1088" y2="88" stroke="#D9DEE3" strokeWidth="2" />
      {rows.map(({ x, title, detail }, index) => (
        <g key={title}>
          <circle cx={x} cy="88" r="26" fill={index === 0 ? "#0E6B6B" : "#EAF5F3"} />
          <text x={x} y="94" fontSize="15" fontWeight="600" textAnchor="middle" fill={index === 0 ? "#FFFFFF" : "#0E6B6B"}>{index + 1}</text>
          <text x={x} y="142" fontSize="17" fontWeight="600" textAnchor="middle" fill="#1B2430">{title}</text>
          <text x={x} y="166" fontSize="13" textAnchor="middle" fill="#4B5563">{detail}</text>
        </g>
      ))}
    </svg>
  );
}

function ClosingMock() {
  const days = [
    { x: 44, label: "T2 12" },
    { x: 136, label: "T3 13" },
    { x: 228, label: "T4 14" },
    { x: 320, label: "T5 15" },
  ];
  return (
    <svg viewBox="0 0 560 340" role="img" aria-label="Minh họa biểu mẫu đặt lịch khám với ngày, giờ và bác sĩ" className="h-auto w-full">
      <rect width="560" height="340" rx="20" fill="#F6F9F8" />
      <rect x="16" y="16" width="528" height="308" rx="14" fill="#FFFFFF" stroke="#D9DEE3" />
      <text x="40" y="54" fontSize="19" fontWeight="600" fill="#1B2430">Đặt lịch khám</text>
      <text x="40" y="76" fontSize="12" fill="#4B5563">Chọn ngày và khung giờ còn trống.</text>
      <text x="40" y="112" fontSize="12" fontWeight="600" fill="#1B2430">Tháng 12</text>
      {days.map(({ x, label }, index) => (
        <g key={label}>
          <rect x={x} y="126" width="80" height="46" rx="9" fill={index === 2 ? "#0E6B6B" : "#F6F9F8"} stroke={index === 2 ? "#0E6B6B" : "#D9DEE3"} />
          <text x={x + 40} y="154" fontSize="12" fontWeight="600" textAnchor="middle" fill={index === 2 ? "#FFFFFF" : "#1B2430"}>{label}</text>
        </g>
      ))}
      <text x="40" y="202" fontSize="12" fontWeight="600" fill="#1B2430">Khung giờ</text>
      {["09:00", "09:30", "10:00"].map((time, index) => (
        <g key={time}>
          <rect x={40 + index * 96} y="214" width="82" height="36" rx="8" fill={index === 1 ? "#EAF5F3" : "#F6F9F8"} stroke={index === 1 ? "#0E6B6B" : "#D9DEE3"} />
          <text x={81 + index * 96} y="237" fontSize="12" textAnchor="middle" fill={index === 1 ? "#0E6B6B" : "#1B2430"}>{time}</text>
        </g>
      ))}
      <rect x="40" y="266" width="216" height="34" rx="8" fill="#F6F9F8" />
      <text x="52" y="288" fontSize="11" fill="#4B5563">Bác sĩ điều trị</text>
      <rect x="272" y="266" width="248" height="42" rx="10" fill="#0E6B6B" />
      <text x="396" y="292" fontSize="14" fontWeight="600" textAnchor="middle" fill="#FFFFFF">Gửi yêu cầu đặt lịch</text>
    </svg>
  );
}

function BookingMockMobile() {
  return (
    <svg viewBox="0 0 400 310" role="img" aria-label="Minh họa sổ khám trực tuyến với lịch hẹn đã xác nhận và toa thuốc đã phát hành" className="h-auto w-full">
      <rect width="400" height="310" rx="18" fill="#F6F9F8" />
      <rect x="12" y="12" width="376" height="286" rx="12" fill="#FFFFFF" stroke="#D9DEE3" />
      <text x="32" y="46" fontSize="17" fontWeight="600" fill="#1B2430">Sổ khám trực tuyến</text>
      <text x="32" y="64" fontSize="11" fill="#4B5563">Cổng bệnh nhân</text>
      <rect x="28" y="80" width="344" height="86" rx="10" fill="#F6F9F8" />
      <text x="44" y="108" fontSize="14" fontWeight="600" fill="#1B2430">12/12 · 09:30</text>
      <text x="44" y="128" fontSize="11" fill="#4B5563">Khám tổng quát · Bác sĩ điều trị</text>
      <rect x="272" y="98" width="88" height="24" rx="12" fill="#E3F1E8" />
      <text x="316" y="114" fontSize="10" fontWeight="600" textAnchor="middle" fill="#1B6B3A">Đã xác nhận</text>
      <rect x="28" y="178" width="344" height="80" rx="10" fill="#F6F9F8" />
      <text x="44" y="206" fontSize="14" fontWeight="600" fill="#1B2430">Toa thuốc</text>
      <text x="44" y="226" fontSize="11" fill="#4B5563">Đã phát hành · Xem trong sổ khám</text>
      <text x="32" y="294" fontSize="13" fontWeight="600" fill="#0E6B6B">Mở sổ khám</text>
    </svg>
  );
}

function VisitMockMobile() {
  const rows = [
    { y: 74, title: "Đặt lịch", detail: "Chọn bác sĩ và giờ trống" },
    { y: 166, title: "Khám", detail: "Trao đổi phương án điều trị" },
    { y: 258, title: "Theo dõi", detail: "Lịch hẹn và toa thuốc" },
  ];
  return (
    <svg viewBox="0 0 400 330" role="img" aria-label="Sơ đồ ba bước: đặt lịch, khám và theo dõi trên sổ khám trực tuyến" className="h-auto w-full">
      <rect width="400" height="330" rx="18" fill="#F6F9F8" />
      <rect x="12" y="12" width="376" height="306" rx="12" fill="#FFFFFF" stroke="#D9DEE3" />
      <line x1="50" y1="74" x2="50" y2="258" stroke="#D9DEE3" strokeWidth="2" />
      {rows.map(({ y, title, detail }, index) => (
        <g key={title}>
          <circle cx="50" cy={y} r="20" fill={index === 0 ? "#0E6B6B" : "#EAF5F3"} />
          <text x="50" y={y + 5} fontSize="13" fontWeight="600" textAnchor="middle" fill={index === 0 ? "#FFFFFF" : "#0E6B6B"}>{index + 1}</text>
          <text x="86" y={y - 2} fontSize="16" fontWeight="600" fill="#1B2430">{title}</text>
          <text x="86" y={y + 18} fontSize="12" fill="#4B5563">{detail}</text>
        </g>
      ))}
    </svg>
  );
}

function SupportMock() {  return (
    <svg viewBox="0 0 380 196" role="img" aria-label="Minh họa hộp thoại hỗ trợ cấp mã liên kết hồ sơ" className="h-auto w-full">
      <rect width="380" height="196" rx="16" fill="#F6F9F8" />
      <rect x="14" y="14" width="352" height="168" rx="12" fill="#FFFFFF" stroke="#D9DEE3" />
      <text x="30" y="38" fontSize="11" fontWeight="600" fill="#0E6B6B">Hỗ trợ truy cập</text>
      <rect x="30" y="52" width="220" height="44" rx="10" fill="#EAF5F3" />
      <text x="44" y="72" fontSize="11" fill="#1B2430">Tôi cần mã liên kết hồ sơ.</text>
      <text x="44" y="87" fontSize="10" fill="#4B5563">Phòng khám cấp khi tôi đến khám.</text>
      <rect x="150" y="108" width="200" height="44" rx="10" fill="#0E6B6B" />
      <text x="164" y="128" fontSize="11" fill="#FFFFFF">Mã có hiệu lực 15 phút.</text>
      <text x="164" y="143" fontSize="10" fill="#D7EEEA">Mỗi mã dùng được một lần.</text>
      <circle cx="330" cy="166" r="4" fill="#0E6B6B" />
    </svg>
  );
}

export default function HomePage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('m-enter');setTimeout(function(){document.documentElement.classList.add('m-enter-done')},700)" }} />
      <header className="nav border-b border-slate-200 bg-white">
        <a href="#noi-dung" className="skip-link sr-only focus:not-sr-only focus:fixed focus:left-4 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-brand">
          Chuyển đến nội dung
        </a>
        <div className="wrap flex flex-wrap items-center justify-between gap-x-4">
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
        <section aria-labelledby="home-title" className="hero hero--split flex items-start border-b border-slate-200" data-enter>
          <div className="wrap">
            <div className="hero-text hero__grid grid gap-6 pt-8 pb-8 sm:gap-10 sm:pt-14 sm:pb-14 lg:grid-cols-12 lg:items-stretch lg:gap-6">
              <div className="hero__text lg:col-span-5">
              <p className="mb-4 text-sm font-semibold text-brand sm:text-base">Phòng khám nha khoa</p>
              <h1 id="home-title" className="text-[2.65rem] font-semibold leading-[1.02] tracking-[-0.055em] sm:text-[3.65rem] lg:text-[3.75rem] xl:text-[4rem]">
                An tâm từ lần <span className="block text-brand">khám đầu tiên.</span>
              </h1>
              <p className="mt-4 max-w-md text-base leading-relaxed text-slate-600 sm:mt-5 sm:text-lg">
                Đặt lịch, trao đổi với bác sĩ về phương án chăm sóc răng miệng và theo dõi lịch hẹn trên sổ khám trực tuyến.
              </p>
              <p className="mt-3 text-sm font-medium text-slate-700">3 bước từ đặt lịch đến tái khám.</p>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-700 sm:mt-4">
                <li>Đặt lịch trực tuyến</li>
                <li aria-hidden="true" className="text-slate-300">·</li>
                <li>Theo dõi lịch hẹn</li>
                <li aria-hidden="true" className="text-slate-300">·</li>
                <li>Toa thuốc điện tử</li>
              </ul>
              <div className="mt-6 flex flex-wrap gap-3 sm:mt-8">
                <Link href="/portal/booking" className="ui-button-primary min-h-12 px-5">
                  <CalendarDays size={18} aria-hidden="true" />
                  Đặt lịch khám
                </Link>
                <a href="#dich-vu" className="ui-button min-h-12 px-5">Xem dịch vụ</a>
              </div>
            </div>

            <figure className="hero__media relative aspect-[16/10] overflow-hidden rounded-2xl bg-brand-soft sm:aspect-[7/5] lg:col-span-6 lg:col-start-7 lg:aspect-auto lg:h-[520px]">
              <Image
                src="/images/landing/dental-consultation.webp"
                alt="Minh họa bác sĩ nha khoa trao đổi với bệnh nhân bằng mô hình răng"
                fill
                preload
                sizes="(min-width: 1280px) 640px, (min-width: 1024px) 52vw, (min-width: 640px) calc(100vw - 96px), calc(100vw - 40px)"
                className="object-cover"
              />
            </figure>
            </div>
          </div>
        </section>

        <section id="dich-vu" aria-labelledby="services-title" className="flex border-b border-slate-200 bg-[#f6f9f8]">
          <div className="wrap flex flex-col justify-center py-10 sm:py-16">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4 sm:mb-10">
              <div>
                <h2 id="services-title" className="text-3xl font-semibold tracking-tight sm:text-5xl">Dịch vụ nha khoa</h2>
                <p className="mt-3 hidden max-w-2xl text-base leading-relaxed text-slate-600 sm:block sm:text-lg">
                  Từ kiểm tra định kỳ đến tư vấn phục hình, hãy chọn nhóm dịch vụ bạn muốn trao đổi khi đặt lịch.
                </p>
              </div>
              <Link href="/portal/booking" className="hidden min-h-11 items-center font-semibold text-brand underline decoration-brand/40 underline-offset-4 hover:text-brand-hover sm:inline-flex">
                Đặt lịch khám
              </Link>
            </div>
            <ul className="grid gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 sm:grid-cols-2 lg:grid-cols-3">
              {services.map(({ icon: Icon, name, description }) => (
                <li key={name} className="group flex items-start gap-3 bg-white p-3 sm:gap-4 sm:p-7">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand sm:size-11">
                    <Icon size={22} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-base font-semibold sm:text-xl">{name}</h3>
                    <p className="mt-1 hidden text-sm leading-snug text-slate-600 sm:mt-1.5 sm:block sm:text-base sm:leading-relaxed">{description}</p>
                  </div>
                </li>
              ))}
            </ul>
            <Link href="/portal/dashboard" aria-label="Mở sổ khám trực tuyến" className="mt-6 block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-focus)]">
              <span className="sm:hidden"><BookingMockMobile /></span>
              <span className="hidden sm:block"><BookingMock /></span>
            </Link>
          </div>
        </section>

        <section id="quy-trinh" aria-labelledby="visit-title" className="flex border-b border-slate-200">
          <div className="wrap flex flex-col py-14 sm:py-16">
            <div className="grid gap-10 lg:grid-cols-12 lg:items-start lg:gap-6">
              <div className="lg:col-span-5">
                <h2 id="visit-title" className="max-w-sm text-3xl font-semibold tracking-tight sm:text-5xl">Một buổi khám diễn ra thế nào?</h2>
                <p className="mt-4 max-w-sm text-base leading-relaxed text-slate-600 sm:text-lg">
                  Ba bước rõ ràng, từ lúc gửi yêu cầu đến khi bạn xem lại kết quả trên sổ khám trực tuyến.
                </p>
                <Link href="/portal" className="mt-5 inline-flex min-h-11 items-center font-semibold text-brand underline decoration-brand/40 underline-offset-4 hover:text-brand-hover">
                  Tìm hiểu về sổ khám trực tuyến
                </Link>
              </div>
              <ol className="divide-y divide-slate-200 border-y border-slate-200 lg:col-span-6 lg:col-start-7">
                {visitSteps.map(({ title, description }, index) => {
                  const Icon = visitStepIcons[index];
                  return (
                    <li key={title} className="grid grid-cols-[auto_minmax(0,1fr)] gap-4 py-7 sm:gap-5">
                      <span aria-hidden="true" className="grid size-10 place-items-center rounded-full bg-brand-soft text-brand">
                        <Icon size={18} />
                      </span>
                      <div>
                        <h3 className="text-xl font-semibold">{title}</h3>
                        <p className="mt-1.5 leading-relaxed text-slate-600">{description}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
            <div className="mt-8">
              <div className="sm:hidden"><VisitMockMobile /></div>
              <div className="hidden sm:block"><VisitMock /></div>
            </div>
          </div>
        </section>

        <section id="hoi-dap" aria-labelledby="faq-title" className="flex">
          <div className="wrap grid gap-10 py-16 sm:py-20 lg:grid-cols-12 lg:items-start lg:gap-6">
            <div className="lg:col-span-5">
              <h2 id="faq-title" className="text-3xl font-semibold tracking-tight sm:text-5xl">Hỏi đáp về cổng bệnh nhân</h2>
              <p className="mt-4 max-w-sm text-base leading-relaxed text-slate-600 sm:text-lg">
                Những điều bệnh nhân thường hỏi trước buổi khám đầu tiên.
              </p>
              <div className="mt-7 max-w-sm rounded-2xl border border-slate-200 bg-[#f6f9f8] p-6">
                <p className="font-semibold">Cần mã liên kết hồ sơ?</p>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Mã một lần do phòng khám cấp khi bạn đến khám. Mỗi mã có hiệu lực 15 phút và chỉ dùng được một lần.
                </p>
                <div className="mt-4 overflow-hidden rounded-xl bg-white">
                  <SupportMock />
                </div>
                <Link href="/portal#ho-tro" className="mt-3 inline-flex min-h-11 items-center font-semibold text-brand underline decoration-brand/40 underline-offset-4 hover:text-brand-hover">
                  Xem hướng dẫn
                </Link>
              </div>
            </div>
            <div className="divide-y divide-slate-200 border-y border-slate-200 lg:col-span-6 lg:col-start-7">
              {faqs.map(({ question, answer }) => (
                <details key={question} className="group">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-6 font-semibold [&::-webkit-details-marker]:hidden">
                    {question}
                    <Plus size={20} className="shrink-0 text-brand transition-transform group-open:rotate-45 motion-safe:transition-transform" aria-hidden="true" />
                  </summary>
                  <p className="pb-7 pr-7 leading-relaxed text-slate-600">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="closing flex border-t border-slate-200 bg-white">
        <div className="wrap flex flex-col justify-between pt-6 pb-[4.5rem]">
          <div>
            <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-5">
                <p className="text-sm font-semibold text-brand">Phòng khám nha khoa</p>
                <h2 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">
                  Sẵn sàng cho buổi khám đầu tiên?
                </h2>
                <p className="mt-4 max-w-lg text-base leading-relaxed text-slate-600 sm:text-lg">
                  Tạo tài khoản cổng bệnh nhân, chọn bác sĩ và khung giờ còn trống, rồi theo dõi lịch hẹn ngay trên sổ khám trực tuyến.
                </p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <Link href="/portal/booking" className="ui-button-primary min-h-12 px-5">
                    <CalendarDays size={18} aria-hidden="true" />
                    Đặt lịch khám
                  </Link>
                  <Link href="/portal" className="ui-button min-h-12 px-5">Mở cổng bệnh nhân</Link>
                </div>
              </div>
              <div className="hidden lg:col-span-6 lg:col-start-7 lg:block">
                <ClosingMock />
              </div>
            </div>

            <div className="mt-6 grid gap-x-6 gap-y-8 sm:grid-cols-12">
              <div className="sm:col-span-4 sm:col-start-1">
                <h3 className="text-sm font-semibold text-slate-900">Cổng bệnh nhân</h3>
                <ul className="mt-3 space-y-1 text-sm text-slate-600">
                  <li><Link className="inline-flex min-h-11 items-center hover:text-brand hover:underline hover:underline-offset-4" href="/portal/booking">Đặt lịch khám</Link></li>
                  <li><Link className="inline-flex min-h-11 items-center hover:text-brand hover:underline hover:underline-offset-4" href="/portal/dashboard">Sổ khám trực tuyến</Link></li>
                  <li><Link className="inline-flex min-h-11 items-center hover:text-brand hover:underline hover:underline-offset-4" href="/portal/account">Liên kết hồ sơ</Link></li>
                </ul>
              </div>
              <div className="sm:col-span-4 sm:col-start-5">
                <h3 className="text-sm font-semibold text-slate-900">Dịch vụ nha khoa</h3>
                <ul className="mt-3 space-y-1 text-sm text-slate-600">
                  {services.slice(0, 3).map(({ name }) => (
                    <li key={name}><a className="inline-flex min-h-11 items-center hover:text-brand hover:underline hover:underline-offset-4" href="#dich-vu">{name}</a></li>
                  ))}
                </ul>
              </div>
              <div className="sm:col-span-4 sm:col-start-9">
                <h3 className="text-sm font-semibold text-slate-900">Hỗ trợ truy cập</h3>
                <ul className="mt-3 space-y-1 text-sm text-slate-600">
                  <li><a className="inline-flex min-h-11 items-center hover:text-brand hover:underline hover:underline-offset-4" href="#hoi-dap">Câu hỏi thường gặp</a></li>
                  <li><Link className="inline-flex min-h-11 items-center hover:text-brand hover:underline hover:underline-offset-4" href="/portal#ho-tro">Hướng dẫn nhận mã</Link></li>
                  <li><Link className="inline-flex min-h-11 items-center hover:text-brand hover:underline hover:underline-offset-4" href="/login">Đăng nhập nhân viên</Link></li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-6">
            <nav aria-label="Các cổng truy cập" className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-brand">
              <Link href="/portal" className="inline-flex min-h-11 items-center hover:underline hover:underline-offset-4">Cổng bệnh nhân</Link>
              <Link href="/login" className="inline-flex min-h-11 items-center hover:underline hover:underline-offset-4">Đăng nhập nhân viên</Link>
              <a href="#dich-vu" className="inline-flex min-h-11 items-center hover:underline hover:underline-offset-4">Dịch vụ</a>
            </nav>
            <p className="mt-2 text-sm text-slate-600">{SITE.name} · Chăm sóc răng miệng cho mọi lứa tuổi.</p>
          </div>
        </div>
      </footer>
    </>
  );
}
