import Link from "next/link";
import { SITE } from "@/config/site";

const links = [
  { href: "/portal/booking", label: "Đặt lịch" },
  { href: "/portal/records", label: "Sổ khám" },
  { href: "/portal/invoices", label: "Hóa đơn" },
  { href: "/portal/prescriptions", label: "Toa thuốc" },
];

export function PortalFooter() {
  return (
    <footer className="border-t border-slate-200 bg-white px-4 py-8 sm:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <Link href="/portal/dashboard" className="inline-flex min-h-11 items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900">
              <span className="grid size-9 place-items-center rounded-xl bg-brand text-white">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-4" aria-hidden="true"><path d="M12 2C8 2 5 5 5 9c0 3 2 5 2 8 0 2 1 4 3 4s2-2 2-4 1-4 3-4 3 2 3 4 1 2 2 2 1-2 1-4c0-3 2-5 2-8 0-4-3-7-7-7z" /></svg>
              </span>
              {SITE.name}
            </Link>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-slate-600">Cổng bệnh nhân · Lịch hẹn, toa thuốc, hóa đơn và sổ khám trực tuyến.</p>
          </div>
          <nav aria-label="Liên kết chân trang" className="flex flex-wrap gap-x-5 gap-y-1">
            {links.map((link) => (
              <Link key={link.href} href={link.href} className="inline-flex min-h-11 items-center text-sm font-medium text-slate-600 transition hover:text-brand">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex flex-col gap-1 border-t border-slate-100 pt-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>Cần hỗ trợ? Liên hệ phòng khám đã cấp mã.</p>
          <p>© {new Date().getFullYear()} {SITE.name}. Tất cả quyền được bảo lưu.</p>
        </div>
      </div>
    </footer>
  );
}
