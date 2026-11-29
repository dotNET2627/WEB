"use client";

import { useRef } from "react";
import { Menu } from "lucide-react";
import { SITE } from "@/config/site";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";

interface NavItem {
  href: string;
  label: string;
  requiredPermission?: string;
  superAdminOnly?: boolean;
}

const allItems: NavItem[] = [
  { href: "/dashboard", label: "Tổng quan", requiredPermission: "reports.view" },
  { href: "/doctor/workspace", label: "Bàn khám bác sĩ", requiredPermission: "appointments.treat" },
  { href: "/reception", label: "Tiếp đón & Check-in" },
  { href: "/patients", label: "Bệnh nhân" },
  { href: "/appointments", label: "Lịch hẹn" },
  { href: "/treatment-plans", label: "Phác đồ điều trị" },
  { href: "/services", label: "Danh mục dịch vụ" },
  { href: "/promotions", label: "Khuyến mãi" },
  { href: "/prescriptions", label: "Đơn thuốc", requiredPermission: "prescriptions.read" },
  { href: "/invoices", label: "Hóa đơn & Thu ngân" },
  { href: "/doctors", label: "Bác sĩ & Ca trực" },
  { href: "/clinics", label: "Chi nhánh" },
  { href: "/inventory", label: "Kho vật tư" },
  { href: "/insurance", label: "Bảo hiểm" },
  { href: "/reports/financial", label: "Báo cáo tài chính" },
  { href: "/cashier-shifts", label: "Chốt ca thu ngân" },
  { href: "/settings", label: "Thiết lập" },
  { href: "/admin/users", label: "Quản trị nhân sự", superAdminOnly: true }
];

export function Sidebar() {
  const pathname = usePathname();
  const mobileMenu = useRef<HTMLDetailsElement>(null);
  const { hasPermission, user } = useAuth();

  const visibleItems = allItems.filter((item) => {
    if (item.superAdminOnly && !user?.roles?.includes("SuperAdmin")) return false;
    return !item.requiredPermission || hasPermission(item.requiredPermission);
  });

  const links = visibleItems.map((item) => {
    const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"));
    return (
      <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}
        onClick={() => { if (mobileMenu.current) mobileMenu.current.open = false; }}
        className={active
          ? "block rounded-lg bg-brand-soft px-3 py-2.5 text-sm font-semibold text-brand"
          : "block rounded-lg px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-100"}>
        {item.label}
      </Link>
    );
  });

  return (
    <aside className="border-b border-slate-200 bg-white px-4 py-3 lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-4">
      <Link className="mb-5 hidden min-h-11 items-center px-3 text-lg font-semibold tracking-tight lg:flex" href="/dashboard">
        {SITE.name}
      </Link>
      <nav className="hidden space-y-1 lg:block" aria-label="Danh mục phòng khám">{links}</nav>
      <details ref={mobileMenu} className="lg:hidden" onKeyDown={(event) => {
        if (event.key === "Escape" && mobileMenu.current?.open) {
          mobileMenu.current.open = false;
          mobileMenu.current.querySelector("summary")?.focus();
        }
      }}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-sm font-semibold hover:bg-slate-50">
          <Menu size={20} className="text-brand" aria-hidden="true" /> Danh mục phòng khám
        </summary>
        <nav className="mt-2 max-h-[60dvh] space-y-1 overflow-y-auto border-t border-slate-200 pt-2" aria-label="Danh mục phòng khám">{links}</nav>
      </details>
    </aside>
  );
}
