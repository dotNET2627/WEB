"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE } from "@/config/site";
import { LogOut } from "lucide-react";
import { requestPortal } from "@/lib/portal-client";

export function PatientShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [error, setError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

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

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-30 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-brand">
        Chuyển đến nội dung
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Link href="/portal/dashboard" className="inline-flex min-h-11 items-center font-semibold tracking-tight text-teal-900">{SITE.name}</Link>
          <button type="button" onClick={logout} disabled={loggingOut}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 disabled:opacity-60">
            <LogOut size={16} aria-hidden="true" />
            {loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}
          </button>
        </div>
        <nav aria-label="Sổ khám" className="mx-auto flex max-w-6xl flex-wrap gap-x-5 px-4 sm:px-8">
          {[{ href: "/portal/dashboard", label: "Sổ khám" }, { href: "/portal/booking", label: "Đặt lịch" }].map(({ href, label }) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}
              className="inline-flex min-h-11 items-center border-b-2 border-transparent px-1 text-sm font-medium text-slate-700 hover:text-brand aria-[current=page]:border-brand aria-[current=page]:text-brand">
              {label}
            </Link>
          ))}
        </nav>
        {error && <p className="mx-auto max-w-6xl px-4 pb-3 text-sm text-rose-800 sm:px-8" role="alert">{error}</p>}
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-12">{children}</main>
    </div>
  );
}
