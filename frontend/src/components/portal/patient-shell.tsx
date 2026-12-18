"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { LogOut, Menu } from "lucide-react";
import { requestPortal } from "@/lib/portal-client";
import type { Profile } from "@/features/portal/portal-types";
import { PatientSidebar } from "./patient-sidebar";
import { PortalFooter } from "./portal-footer";

export function PatientShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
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

  // Trả focus về nút hamburger khi drawer đóng (không nhảy focus lần đầu mount).
  const drawerWasOpen = useRef(false);
  useEffect(() => {
    if (menuOpen) {
      drawerWasOpen.current = true;
      return;
    }
    if (drawerWasOpen.current) {
      drawerWasOpen.current = false;
      document.querySelector<HTMLButtonElement>('button[aria-label="Mở danh mục"]')?.focus();
    }
  }, [menuOpen]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-30 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-brand">
        Chuyển đến nội dung
      </a>
      <PatientSidebar mobileOpen={menuOpen} onMobileClose={() => setMenuOpen(false)} profileName={profileName} />
      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-5 py-3 sm:px-8">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="flex size-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
              aria-label="Mở danh mục"
              aria-expanded={menuOpen}
            >
              <Menu size={22} aria-hidden="true" />
            </button>
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-700">{profileName}</span>
            <button type="button" onClick={logout} disabled={loggingOut}
              aria-label="Đăng xuất"
              className="flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-60">
              <LogOut size={16} aria-hidden="true" />
              <span className="hidden sm:inline">{loggingOut ? "Đang xuất…" : "Đăng xuất"}</span>
            </button>
          </div>
          {error && <p className="mx-auto max-w-7xl px-5 pb-3 text-sm text-rose-600 sm:px-8" role="alert">{error}</p>}
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-5 pb-12 pt-8 sm:px-8 sm:pt-10">{children}</main>
        <PortalFooter />
      </div>
    </div>
  );
}