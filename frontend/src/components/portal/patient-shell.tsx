"use client";

import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE } from "@/config/site";
import { LogOut, CalendarDays, ClipboardList, UserRound, Receipt, Pill } from "lucide-react";
import { requestPortal } from "@/lib/portal-client";
import type { Profile } from "@/features/portal/portal-types";
import { BottomNav } from "./BottomNav";

export function PatientShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [error, setError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [profileName, setProfileName] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void requestPortal<Profile>("me", { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setProfileName(data.fullName); })
      .catch(() => { /* header ẩn tên khi lỗi, không chặn trang */ });
    return () => controller.abort();
  }, []);

  const logout = async () => {
    setError("");
    setLoggingOut(true);
    try {
      await requestPortal("session", { method: "DELETE" });
      window.location.replace("/portal/login");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Chưa thể đăng xuất.");
      setLoggingOut(false);
    }
  };

  const navItems = [
    { href: "/portal/records", label: "Sổ khám", icon: ClipboardList },
    { href: "/portal/booking", label: "Đặt lịch", icon: CalendarDays },
    { href: "/portal/invoices", label: "Hóa đơn", icon: Receipt },
    { href: "/portal/prescriptions", label: "Toa thuốc", icon: Pill },
    { href: "/portal/profile", label: "Tài khoản", icon: UserRound },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-30 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-brand">
        Chuyển đến nội dung
      </a>
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <Link href="/portal/dashboard" className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight text-slate-900">
            <span className="grid size-10 place-items-center rounded-xl bg-brand text-white">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden="true"><path d="M12 2C8 2 5 5 5 9c0 3 2 5 2 8 0 2 1 4 3 4s2-2 2-4 1-4 3-4 3 2 3 4 1 2 2 2 1-2 1-4c0-3 2-5 2-8 0-4-3-7-7-7z"/></svg>
            </span>
            {SITE.name}
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            {navItems.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${pathname === href ? "bg-brand-soft text-brand" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}>
                <Icon size={16} aria-hidden="true" /> {label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            {profileName && (
              <span className="hidden max-w-40 truncate text-sm font-medium text-slate-700 sm:block">{profileName}</span>
            )}
            <button type="button" onClick={logout} disabled={loggingOut}
              className="flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-60">
              <LogOut size={16} aria-hidden="true" />
              {loggingOut ? "Đang xuất…" : "Đăng xuất"}
            </button>
          </div>
        </div>
        {error && <p className="mx-auto max-w-7xl px-5 pb-3 text-sm text-rose-600 sm:px-8" role="alert">{error}</p>}
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-5 pb-28 pt-8 sm:px-8 sm:pt-10 md:pb-10">{children}</main>
      <BottomNav />
    </div>
  );
}