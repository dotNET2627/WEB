"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Building2, ClipboardList, LayoutDashboard, Settings, ShieldCheck, Users } from "lucide-react";
import { SITE } from "@/config/site";

const navItems = [
  { href: "/admin/dashboard", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/admin/clinics", label: "Phòng khám và chi nhánh", icon: Building2, developmentOnly: true },
  { href: "/admin/users", label: "Nhân sự", icon: Users },
  { href: "/admin/roles", label: "Vai trò và phân quyền", icon: ShieldCheck },
  { href: "/admin/audit-logs", label: "Nhật ký kiểm toán", icon: ClipboardList },
  { href: "/admin/settings", label: "Thiết lập hệ thống", icon: Settings, developmentOnly: true },
];

export function AdminSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <aside className="flex h-full flex-col gap-5 bg-white lg:w-60 lg:overflow-y-auto lg:border-r lg:border-slate-200 lg:p-4">
      <div className="hidden border-b border-slate-200 px-3 pb-4 lg:block">
        <Link href="/admin/dashboard" className="text-lg font-semibold tracking-tight">{SITE.name}</Link>
        <p className="mt-1 text-sm text-slate-600">Quản trị hệ thống</p>
      </div>
      <nav aria-label="Danh mục quản trị" className="space-y-1">
        {navItems.filter((item) => !item.developmentOnly || process.env.NODE_ENV !== "production").map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(href + "/");
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} onClick={onNavigate}
              className={active
                ? "flex min-h-11 items-center gap-3 rounded-lg bg-brand-soft px-3 text-sm font-semibold text-brand"
                : "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-slate-700 hover:bg-slate-100"}>
              <Icon className="shrink-0" size={18} aria-hidden="true" /> {label}
            </Link>
          );
        })}
      </nav>
      <Link href="/dashboard" onClick={onNavigate} className="ui-button mt-auto">
        <ArrowLeft size={16} aria-hidden="true" /> Cổng nhân viên
      </Link>
    </aside>
  );
}
