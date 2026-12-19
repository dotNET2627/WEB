"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Drawer } from "@/components/ui/drawer";
import { useAdminPreferences } from "@/lib/admin-preferences";
import { AdminSidebar } from "./admin-sidebar";
import { AdminHeader } from "./admin-header";

export function AdminShell({ children }: { children: ReactNode }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setIsMobileMenuOpen(false), []);
  const reduceMotion = useAdminPreferences().reduceMotion;

  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-reduce-motion", reduceMotion);
    return () => root.removeAttribute("data-reduce-motion");
  }, [reduceMotion]);

  return (
    <div className={`min-h-screen bg-[var(--color-bg)] text-[var(--color-text)] lg:grid lg:grid-cols-[var(--sidebar-w)_minmax(0,1fr)] ${reduceMotion ? "[&_*]:!transition-none [&_*]:!animate-none" : ""}`}>
      {reduceMotion && (
        <style>{`[data-reduce-motion] *, [data-reduce-motion] *::before, [data-reduce-motion] *::after { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; scroll-behavior: auto !important; }`}</style>
      )}
      <a
        href="#admin-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[var(--radius)] focus:bg-[var(--color-surface)] focus:px-4 focus:py-3 focus:text-[var(--color-primary)]"
      >
        Chuyển đến nội dung
      </a>
      <div className="hidden lg:sticky lg:top-0 lg:block lg:h-dvh">
        <AdminSidebar />
      </div>
      <Drawer isOpen={isMobileMenuOpen} onClose={closeMenu} title="Danh mục quản trị" placement="right">
        <AdminSidebar onNavigate={closeMenu} />
      </Drawer>
      <div className="min-w-0">
        <AdminHeader onOpenMobile={() => setIsMobileMenuOpen(true)} />
        <main id="admin-main" tabIndex={-1} className="mx-auto min-w-0 max-w-[96rem] p-4 md:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
