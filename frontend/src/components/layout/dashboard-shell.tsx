"use client";

import { useState } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { Sidebar } from "@/components/layout/sidebar";
import { useAuth } from "@/hooks/useAuth";

export function DashboardShell({ children }: Readonly<{ children: React.ReactNode }>) {
  const { isLoading } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (isLoading) {
    return <p role="status" className="grid min-h-screen place-items-center bg-white text-sm text-slate-600">Đang tải…</p>;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="lg:flex">
        {/* Sidebar is fixed, content has margin-left */}
        <Sidebar
          collapsed={sidebarCollapsed}
          onCollapseChange={setSidebarCollapsed}
          mobileOpen={mobileMenuOpen}
          onMobileClose={() => setMobileMenuOpen(false)}
        />
        <div className={`lg:ml-64 transition-all duration-300 ease-out min-w-0 flex-1 ${sidebarCollapsed ? "lg:ml-16" : ""}`}>
          <AppHeader onOpenMenu={() => setMobileMenuOpen(true)} />
          <main id="main-content" className="mx-auto min-w-0 max-w-7xl p-4 md:p-6">{children}</main>
        </div>
      </div>
    </div>
  );
}