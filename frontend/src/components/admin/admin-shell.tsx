"use client";

import { useCallback, useState, type ReactNode } from "react";
import { Drawer } from "@/components/ui/drawer";
import { AdminSidebar } from "./admin-sidebar";
import { AdminHeader } from "./admin-header";

export function AdminShell({ children }: { children: ReactNode }) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setIsMobileMenuOpen(false), []);

  return (
    <div className="min-h-screen bg-white text-slate-900 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="hidden lg:sticky lg:top-0 lg:block lg:h-dvh">
        <AdminSidebar />
      </div>
      <Drawer isOpen={isMobileMenuOpen} onClose={closeMenu} title="Danh mục quản trị" placement="right">
        <AdminSidebar onNavigate={closeMenu} />
      </Drawer>
      <div className="min-w-0">
        <AdminHeader onOpenMobile={() => setIsMobileMenuOpen(true)} />
        <main className="mx-auto min-w-0 max-w-7xl p-4 md:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
