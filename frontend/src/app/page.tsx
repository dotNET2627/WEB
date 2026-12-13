import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarDays, ClipboardList, ClipboardPlus, Cross, Droplets, Layers, LifeBuoy, ScanLine, Smile, Sparkles, Star, Users, Clock, MapPin, Phone } from "lucide-react";
import { SITE } from "@/config/site";

const description = "Phòng khám nha khoa Dental Care - Đặt lịch khám, theo dõi lịch hẹn và quản lý sổ khám trực tuyến.";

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
};

const services = [
  { icon: ClipboardPlus, name: "Khám tổng quát", description: "Kiểm tra tình trạng răng, nướu và trao đổi với bác sĩ về nhu cầu chăm sóc." },
  { icon: Droplets, name: "Vệ sinh & nha chu", description: "Cạo vôi, đánh bóng và điều trị các vấn đề về nướu." },
  { icon: Layers, name: "Hàn trám", description: "Phục hồi răng bị sâu, mẻ hoặc mất mô răng với vật liệu cao cấp." },
  { icon: ScanLine, name: "Điều trị tủy", description: "Thăm khám và đánh giá lựa chọn điều trị khi răng có vấn đề về tủy." },
  { icon: Cross, name: "Phục hình & implant", description: "Mão răng, cầu răng, phục hình răng mất và implant." },
  { icon: Sparkles, name: "Chỉnh nha", description: "Đánh giá khớp cắn và phương án chỉnh nha phù hợp." },
];

const testimonials = [
  { name: "Chị Lan", text: "Đặt lịch rất tiện, bác sĩ tận tâm. Sổ khám online giúp tôi theo dõi lịch hẹn dễ dàng.", rating: 5 },
  { name: "Anh Minh", text: "Phòng khám sạch sẽ, hiện đại. Tôi rất hài lòng với dịch vụ implant.", rating: 5 },
  { name: "Chị Hương", text: "Đội ngũ thân thiện, giải thích rõ ràng. Con tôi không còn sợ đi khám răng.", rating: 5 },
];

export default function HomePage() {
  return (
    <>
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <Link href="/" className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap text-xl font-bold tracking-tight text-slate-900">
            <span className="grid size-10 place-items-center rounded-xl bg-brand text-white">
              <Smile size={22} strokeWidth={1.7} aria-hidden="true" />
            </span>
            {SITE.name}
          </Link>
          <nav className="hidden items-center gap-8 text-sm font-medium text-slate-600 lg:flex">
            <a href="#dich-vu" className="whitespace-nowrap transition hover:text-brand">Dịch vụ</a>
            <a href="#quy-trinh" className="whitespace-nowrap transition hover:text-brand">Quy trình</a>
            <a href="#danh-gia" className="whitespace-nowrap transition hover:text-brand">Đánh giá</a>
            <a href="#hoi-dap" className="whitespace-nowrap transition hover:text-brand">Hỏi đáp</a>
          </nav>
          <div className="flex items-center gap-3">
            <Link href="/portal" className="hidden text-sm font-medium text-slate-600 transition hover:text-brand sm:block">Cổng bệnh nhân</Link>
            <Link href="/portal/booking" className="inline-flex items-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-hover">
              <CalendarDays size={16} aria-hidden="true" /> Đặt lịch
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
                <Star size={14} fill="currentColor" aria-hidden="true" /> Phòng khám nha khoa uy tín
              </span>
              <h1 className="mt-6 text-4xl font-bold leading-tight tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
                Nụ cười khỏe đẹp,<br />
                <span className="text-brand">bắt đầu từ đây.</span>
              </h1>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-slate-600">
                Đặt lịch khám nhanh chóng, theo dõi lịch hẹn và toa thuốc trên sổ khám trực tuyến. Chăm sóc răng miệng chuyên nghiệp cho mọi lứa tuổi.
              </p>
              <div className="mt-8 flex flex-wrap gap-4">
                <Link href="/portal/booking" className="inline-flex items-center gap-2 rounded-full bg-brand px-7 py-3.5 text-base font-semibold text-white shadow-lg shadow-brand/25 transition hover:bg-brand-hover">
                  <CalendarDays size={18} aria-hidden="true" /> Đặt lịch khám
                </Link>
                <a href="#dich-vu" className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-7 py-3.5 text-base font-semibold text-slate-700 transition hover:border-brand hover:text-brand">
                  Xem dịch vụ <ArrowRight size={18} aria-hidden="true" />
                </a>
              </div>
              <div className="mt-10 flex flex-wrap gap-6 text-sm text-slate-500">
                <span className="flex items-center gap-2"><Clock size={16} className="text-brand" aria-hidden="true" /> Mở cửa 8:00 - 20:00</span>
                <span className="flex items-center gap-2"><MapPin size={16} className="text-brand" aria-hidden="true" /> 123 Nguyễn Huệ, Q1</span>
                <span className="flex items-center gap-2"><Phone size={16} className="text-brand" aria-hidden="true" /> 028 1234 5678</span>
              </div>
            </div>
            <div className="relative">
              <div className="relative aspect-[4/3] overflow-hidden rounded-3xl shadow-2xl">
                <Image src="/images/landing/dental-consultation.webp" alt="Bác sĩ nha khoa trao đổi với bệnh nhân" fill className="object-cover" priority sizes="(max-width: 1024px) 100vw, 50vw" />
              </div>
              <div className="absolute -bottom-6 -left-6 rounded-2xl bg-white p-4 shadow-xl">
                <div className="flex items-center gap-3">
                  <div className="grid size-12 place-items-center rounded-xl bg-brand-soft text-brand">
                    <Users size={22} aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-slate-900">5,000+</p>
                    <p className="text-xs text-slate-500">Bệnh nhân hài lòng</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Services */}
        <section id="dich-vu" className="bg-white py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-widest text-brand">Dịch vụ</p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Chăm sóc răng miệng toàn diện</h2>
              <p className="mt-4 text-lg text-slate-600">Từ khám định kỳ đến phục hình cao cấp, chúng tôi đồng hành cùng bạn trên hành trình chăm sóc nụ cười.</p>
            </div>
            <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {services.map(({ icon: Icon, name, description }) => (
                <div key={name} className="group rounded-2xl border border-slate-200 bg-white p-8 transition hover:border-brand/30 hover:shadow-lg">
                  <div className="grid size-14 place-items-center rounded-xl bg-brand-soft text-brand transition group-hover:bg-brand group-hover:text-white">
                    <Icon size={26} strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 text-xl font-semibold text-slate-900">{name}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{description}</p>
                  <Link href="/portal/booking" className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand opacity-0 transition group-hover:opacity-100">
                    Đặt lịch <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Process */}
        <section id="quy-trinh" className="bg-slate-50 py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="grid gap-12 lg:grid-cols-2 lg:items-center lg:gap-20">
              <div>
                <p className="text-sm font-semibold uppercase tracking-widest text-brand">Quy trình</p>
                <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">3 bước đơn giản</h2>
                <p className="mt-4 text-lg text-slate-600">Từ đặt lịch đến theo dõi kết quả, mọi thứ đều trên sổ khám trực tuyến.</p>
                <ol className="mt-10 space-y-8">
                  {[
                    { title: "Đặt lịch khám", desc: "Chọn bác sĩ, khung giờ trống và gửi yêu cầu. Phòng khám xác nhận trong thời gian ngắn." },
                    { title: "Buổi khám & tư vấn", desc: "Bác sĩ trao đổi tình trạng răng miệng, phương án và chi phí dự kiến." },
                    { title: "Theo dõi trên sổ khám", desc: "Xem lịch hẹn, toa thuốc đã phát hành và gửi yêu cầu tái khám." },
                  ].map((step, i) => (
                    <li key={step.title} className="flex gap-5">
                      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-lg font-bold text-white">{i + 1}</span>
                      <div>
                        <h3 className="text-lg font-semibold text-slate-900">{step.title}</h3>
                        <p className="mt-1 text-sm leading-relaxed text-slate-600">{step.desc}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
              <div className="relative aspect-[4/3] overflow-hidden rounded-3xl shadow-xl">
                <Image src="/images/landing/dental-consultation.webp" alt="Quy trình khám tại phòng khám" fill className="object-cover" sizes="(max-width: 1024px) 100vw, 50vw" />
              </div>
            </div>
          </div>
        </section>

        {/* Testimonials */}
        <section id="danh-gia" className="bg-white py-20 sm:py-28">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-widest text-brand">Đánh giá</p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Bệnh nhân nói gì về chúng tôi</h2>
            </div>
            <div className="mt-16 grid gap-8 md:grid-cols-3">
              {testimonials.map((t) => (
                <div key={t.name} className="rounded-2xl border border-slate-200 bg-slate-50 p-8">
                  <div className="flex gap-1 text-amber-400">
                    {Array.from({ length: t.rating }).map((_, i) => <Star key={i} size={16} fill="currentColor" aria-hidden="true" />)}
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-slate-600">&ldquo;{t.text}&rdquo;</p>
                  <p className="mt-4 text-sm font-semibold text-slate-900">{t.name}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="hoi-dap" className="bg-slate-50 py-20 sm:py-28">
          <div className="mx-auto max-w-3xl px-5 sm:px-8">
            <h2 className="text-center text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Câu hỏi thường gặp</h2>
            <div className="mt-12 divide-y divide-slate-200">
              {[
                { q: "Tôi đặt lịch trực tuyến như thế nào?", a: "Vào cổng bệnh nhân, đăng nhập, chọn bác sĩ và khung giờ còn trống, sau đó gửi yêu cầu." },
                { q: "Chưa có tài khoản bệnh nhân thì làm sao?", a: "Đăng ký bằng email hoặc Google, sau đó dùng mã phòng khám cấp để liên kết hồ sơ." },
                { q: "Chi phí điều trị biết khi nào?", a: "Bác sĩ trao đổi về các hạng mục và chi phí dự kiến trong buổi khám." },
                { q: "Xem lịch hẹn và toa thuốc ở đâu?", a: "Trên sổ khám trực tuyến sau khi liên kết hồ sơ." },
              ].map((faq) => (
                <details key={faq.q} className="group py-5">
                  <summary className="flex cursor-pointer items-center justify-between font-medium text-slate-900">
                    {faq.q}
                    <span className="ml-4 text-brand transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600">{faq.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="bg-brand py-20 sm:py-24">
          <div className="mx-auto max-w-4xl px-5 text-center sm:px-8">
            <h2 className="text-3xl font-bold text-white sm:text-4xl">Sẵn sàng cho buổi khám đầu tiên?</h2>
            <p className="mt-4 text-lg text-white/80">Tạo tài khoản cổng bệnh nhân, chọn bác sĩ và khung giờ, theo dõi lịch hẹn trên sổ khám trực tuyến.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link href="/portal/booking" className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-base font-semibold text-brand transition hover:bg-slate-100">
                <CalendarDays size={18} aria-hidden="true" /> Đặt lịch khám
              </Link>
              <Link href="/portal" className="inline-flex items-center gap-2 rounded-full border border-white/30 px-7 py-3.5 text-base font-semibold text-white transition hover:bg-white/10">
                Mở cổng bệnh nhân
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-12">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Link href="/" className="inline-flex items-center gap-2.5 text-lg font-bold text-slate-900">
                <span className="grid size-9 place-items-center rounded-xl bg-brand text-white"><Smile size={18} aria-hidden="true" /></span>
                {SITE.name}
              </Link>
              <p className="mt-3 text-sm text-slate-600">Chăm sóc răng miệng cho mọi lứa tuổi.</p>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Cổng bệnh nhân</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li><Link href="/portal/booking" className="hover:text-brand">Đặt lịch khám</Link></li>
                <li><Link href="/portal/dashboard" className="hover:text-brand">Sổ khám trực tuyến</Link></li>
                <li><Link href="/portal/account" className="hover:text-brand">Liên kết hồ sơ</Link></li>
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Dịch vụ</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                {services.slice(0, 3).map(({ name }) => <li key={name}><a href="#dich-vu" className="hover:text-brand">{name}</a></li>)}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Liên hệ</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li className="flex items-center gap-2"><MapPin size={14} aria-hidden="true" /> 123 Nguyễn Huệ, Q1, TP.HCM</li>
                <li className="flex items-center gap-2"><Phone size={14} aria-hidden="true" /> 028 1234 5678</li>
                <li className="flex items-center gap-2"><Clock size={14} aria-hidden="true" /> 8:00 - 20:00, T2-CN</li>
              </ul>
            </div>
          </div>
          <div className="mt-8 border-t border-slate-200 pt-6 text-center text-sm text-slate-500">
            © {new Date().getFullYear()} {SITE.name}. Tất cả quyền được bảo lưu.
          </div>
        </div>
      </footer>
    </>
  );
}