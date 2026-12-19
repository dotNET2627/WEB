"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE } from "@/config/site";
import { CalendarDays, ClipboardList, House, Pill, Receipt, UserRound, X } from "lucide-react";

const navItems = [
  { href: "/portal/dashboard", label: "Trang chủ", icon: House },
  { href: "/portal/records", label: "Sổ khám", icon: ClipboardList },
  { href: "/portal/booking", label: "Đặt lịch", icon: CalendarDays },
  { href: "/portal/invoices", label: "Hóa đơn", icon: Receipt },
  { href: "/portal/prescriptions", label: "Toa thuốc", icon: Pill },
  { href: "/portal/profile", label: "Tài khoản", icon: UserRound },
] as const;

function Logo() {
  return (
    <Link href="/portal/dashboard" className="inline-flex min-h-11 items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand text-white shadow-sm shadow-brand/20">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5" aria-hidden="true"><path d="M12 2C8 2 5 5 5 9c0 3 2 5 2 8 0 2 1 4 3 4s2-2 2-4 1-4 3-4 3 2 3 4 1 2 2 2 1-2 1-4c0-3 2-5 2-8 0-4-3-7-7-7z" /></svg>
      </span>
      <span className="truncate">{SITE.name}</span>
    </Link>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <ul className="space-y-1">
      {navItems.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <li key={href}>
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={`group flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition ${
                active ? "bg-brand-soft text-brand shadow-[inset_3px_0_0_var(--color-primary)]" : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
              }`}
            >
              <Icon size={18} aria-hidden="true" className="shrink-0" />
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function PatientSidebar({ mobileOpen, onMobileClose, profileName }: {
  mobileOpen: boolean;
  onMobileClose: () => void;
  profileName: string;
}) {
  const pathname = usePathname();

  // Đóng drawer khi đổi route để người dùng mobile không bị kẹt menu.
  useEffect(() => {
    if (mobileOpen) onMobileClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onMobileClose();
    };
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen, onMobileClose]);

  // Drawer luôn mounted để trượt ra/vào mượt; aria-hidden + inert khi đóng.
  const [visible, setVisible] = useState(mobileOpen);
  useEffect(() => { setVisible(mobileOpen); }, [mobileOpen]);

  const closeButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (visible) closeButtonRef.current?.focus();
  }, [visible]);

  return (
    <>
      {/* Desktop: sidebar trái cố định */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-[var(--color-border)] bg-[var(--color-surface)] lg:flex">
        <div className="shrink-0 border-b border-[var(--color-border)] px-5 py-3.5">
          <Logo />
          <p className="mt-0.5 pl-11.5 text-xs font-medium text-[var(--color-text-muted)]">Sổ khám trực tuyến</p>
        </div>
        <nav aria-label="Danh mục" className="flex-1 overflow-y-auto p-3">
          <p className="px-3 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">Cá nhân</p>
          <NavLinks />
        </nav>
        <div className="shrink-0 space-y-3 border-t border-[var(--color-border)] p-4">
          {profileName && (
            <div className="flex items-center gap-2.5 rounded-lg bg-[var(--color-surface-muted)] p-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand" aria-hidden="true">
                {profileName.trim().charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-[var(--color-text)]">{profileName}</span>
                <span className="block text-xs text-[var(--color-text-muted)]">Cổng bệnh nhân</span>
              </span>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile: drawer trượt ra/vào từ trái */}
      <div className={`lg:hidden ${visible ? "" : "pointer-events-none"}`}>
        <div
          className={`fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[1px] transition-opacity duration-300 motion-reduce:transition-none ${visible ? "opacity-100" : "opacity-0"}`}
          aria-hidden="true"
          onClick={onMobileClose}
        />
        <aside
          inert={!visible}
          aria-hidden={!visible}
          aria-label="Danh mục"
          className={`fixed inset-y-0 left-0 z-50 flex w-80 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-2xl transition-[translate] duration-300 ease-out motion-reduce:transition-none ${visible ? "translate-x-0" : "-translate-x-full"}`}
        >
          <div className="flex min-h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-4">
            <span className="text-base font-semibold text-slate-900">Danh mục</span>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onMobileClose}
              className="flex size-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
              aria-label="Đóng danh mục"
            >
              <X size={22} aria-hidden="true" />
            </button>
          </div>
          <nav aria-label="Danh mục di động" className="flex-1 overflow-y-auto p-3">
            <NavLinks onNavigate={onMobileClose} />
          </nav>
          {profileName && (
            <div className="shrink-0 border-t border-slate-100 p-4">
              <p className="truncate text-sm font-semibold text-slate-900">{profileName}</p>
              <p className="mt-0.5 text-xs text-slate-500">Cổng bệnh nhân</p>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
