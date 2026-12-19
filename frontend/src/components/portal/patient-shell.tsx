"use client";

import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { LogOut, Menu } from "lucide-react";
import { requestPortal } from "@/lib/portal-client";
import type { Profile } from "@/features/portal/portal-types";
import { PatientSidebar } from "./patient-sidebar";
import { PortalFooter } from "./portal-footer";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "BN";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function PatientShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void requestPortal<Profile>("me", { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setProfile(data); })
      .catch(() => { /* header ẩn thông tin hồ sơ khi lỗi, không chặn trang */ });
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

  const profileName = profile?.fullName ?? "";

  return (
    <div className="min-h-screen bg-slate-50/80 text-slate-900">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-30 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-brand">
        Chuyển đến nội dung
      </a>
      <PatientSidebar mobileOpen={menuOpen} onMobileClose={() => setMenuOpen(false)} profileName={profileName} />
      <div className="min-h-screen lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMenuOpen(true)}
                className="flex size-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 lg:hidden"
                aria-label="Mở danh mục"
                aria-expanded={menuOpen}
              >
                <Menu size={22} aria-hidden="true" />
              </button>
              <span className="hidden text-sm font-semibold text-slate-500 lg:inline">Cổng bệnh nhân</span>
              {profileName && (
                <span className="flex min-w-0 items-center gap-2.5 lg:hidden">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand" aria-hidden="true">
                    {initials(profileName)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-900">{profileName}</span>
                    {profile?.clinicName && <span className="block truncate text-xs text-slate-500">{profile.clinicName}</span>}
                  </span>
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {profile && profile.verificationStatus === "Pending" && (
                <span className="hidden rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-200 sm:inline-flex">
                  Chờ xác minh
                </span>
              )}
              <button type="button" onClick={logout} disabled={loggingOut}
                aria-label="Đăng xuất"
                className="flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60">
                <LogOut size={16} aria-hidden="true" />
                <span className="hidden sm:inline">{loggingOut ? "Đang xuất…" : "Đăng xuất"}</span>
              </button>
            </div>
          </div>
          {error && <p className="mx-auto max-w-7xl px-4 pb-3 text-sm text-rose-600 sm:px-8" role="alert">{error}</p>}
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl px-4 pb-12 pt-6 sm:px-8 sm:pt-8">{children}</main>
        <PortalFooter />
      </div>
    </div>
  );
}
