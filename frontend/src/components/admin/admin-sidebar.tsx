"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, ClipboardList, LayoutDashboard, Loader2, LogOut, Settings, ShieldCheck, User, Users, Wallet } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { SITE } from "@/config/site";

const sections = [
  {
    label: "Giám sát",
    items: [
      { href: "/admin/dashboard", label: "Tổng quan", icon: LayoutDashboard },
      { href: "/admin/audit-logs", label: "Nhật ký kiểm toán", icon: ClipboardList }
    ]
  },
  {
    label: "Quản trị",
    items: [
      { href: "/admin/roles", label: "Vai trò & phân quyền", icon: ShieldCheck },
      { href: "/admin/clinics", label: "Chi nhánh", icon: Building2 },
      { href: "/admin/users", label: "Quản lý nhân sự", icon: Users },
      { href: "/admin/payroll", label: "Lương & Thưởng", icon: Wallet }
    ]
  },
  {
    label: "Hệ thống",
    items: [{ href: "/admin/settings", label: "Thiết lập", icon: Settings }]
  }
];

export function AdminSidebar({ onNavigate, onLogout }: { onNavigate?: () => void; onLogout?: () => void }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [busy, setBusy] = useState(false);

  const handleLogout = async () => {
    setBusy(true);
    try { await logout("/admin/login"); } finally { setBusy(false); }
  };

  return (
    <aside className="flex h-full flex-col bg-white lg:w-[var(--sidebar-w)] lg:overflow-y-auto lg:border-r lg:border-slate-200">
      <div className="border-b border-slate-200 px-5 py-5">
        <Link href="/admin/dashboard" className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900">
          <span className="grid size-9 place-items-center rounded-xl bg-brand text-white">
            <ShieldCheck size={18} aria-hidden="true" />
          </span>
          {SITE.name}
        </Link>
        <p className="mt-1.5 pl-[46px] text-xs font-medium text-slate-500">Quản trị hệ thống</p>
      </div>
      <nav aria-label="Danh mục quản trị" className="flex-1 space-y-6 px-3 py-5">
        {sections.map((section) => (
          <div key={section.label}>
            <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-widest text-slate-500">
              {section.label}
            </p>
            <div className="space-y-1">
              {section.items.map(({ href, label, icon: Icon }) => {
                const active = pathname === href || pathname.startsWith(href + "/");
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    onClick={onNavigate}
                    className={`flex min-h-10 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                      active
                        ? "bg-brand-soft text-brand shadow-sm"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                  >
                    <Icon size={18} className={`shrink-0 transition-colors ${active ? "text-brand" : "text-slate-400"}`} aria-hidden="true" />
                    {label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="shrink-0 space-y-2 border-t border-slate-200 px-3 py-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-slate-100 text-slate-600">
            <User size={17} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">
              {user?.fullName || "Quản trị viên"}
            </p>
            <p className="truncate text-xs text-slate-500">
              {user?.email || "admin@clinic.vn"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout ?? handleLogout}
          disabled={busy}
          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 hover:border-slate-300 transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
          aria-label="Đăng xuất"
          title="Đăng xuất khỏi hệ thống"
        >
          {busy ? <Loader2 size={15} className="motion-safe:animate-spin" aria-hidden="true" /> : <LogOut size={15} className="text-slate-400" aria-hidden="true" />}
          <span>{busy ? "Đang thoát..." : "Đăng xuất"}</span>
        </button>
      </div>
    </aside>
  );
}