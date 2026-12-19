"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { Sidebar } from "@/components/layout/sidebar";
import { useAuth } from "@/hooks/useAuth";

const routePermissions: { prefix: string; anyOf?: string[]; allOf?: string[] }[] = [
  { prefix: "/dental/invoices", anyOf: ["invoices.read"] },
  { prefix: "/dental/expenses", anyOf: ["expenses.read"] },
  { prefix: "/dental/inventory", anyOf: ["inventory.read"] },
  { prefix: "/dental/patients", anyOf: ["patients.read"] },
  { prefix: "/dental/treatment-plans", anyOf: ["patients.read"] },
  { prefix: "/dental/doctors", anyOf: ["doctors.read"] },
  { prefix: "/dental/clinics", anyOf: ["clinics.read"] }
];

function requiredPermission(pathname: string) {
  return routePermissions.find(({ prefix }) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function DashboardShell({ children }: Readonly<{ children: React.ReactNode }>) {
  const { isLoading, hasPermission } = useAuth();
  const pathname = usePathname();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (isLoading) {
    return (
      <div role="status" className="grid min-h-screen place-items-center bg-[var(--color-bg)] text-sm text-[var(--color-text-muted)]">
        <div className="flex items-center gap-2.5">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--color-primary)] border-t-transparent" />
          <span>Đang tải…</span>
        </div>
      </div>
    );
  }

  const rule = requiredPermission(pathname);
  const allowed = !rule ||
    (rule.allOf?.every(hasPermission) ?? true) &&
    (rule.anyOf?.some(hasPermission) ?? true);
  if (!allowed) {
    return (
      <main id="main-content" className="grid min-h-screen place-items-center bg-[var(--color-bg)] p-6">
        <p role="alert" className="max-w-md rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-6 py-5 text-center text-sm text-[var(--color-text)] shadow-[var(--shadow-subtle)]">
          Bạn chưa có quyền truy cập trang này. Liên hệ quản trị viên để được cấp quyền.
        </p>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg)] text-[var(--color-text)]">
      <div className="lg:flex">
        {/* Sidebar is fixed, content has margin-left */}
        <Sidebar
          collapsed={sidebarCollapsed}
          onCollapseChange={setSidebarCollapsed}
          mobileOpen={mobileMenuOpen}
          onMobileClose={() => setMobileMenuOpen(false)}
        />
        <div className={`min-w-0 flex-1 transition-all duration-300 ease-out ${sidebarCollapsed ? "lg:ml-16" : "lg:ml-64"}`}>
          <AppHeader onOpenMenu={() => setMobileMenuOpen(true)} />
          <main id="main-content" className="mx-auto min-w-0 max-w-7xl px-4 py-5 sm:px-6 sm:py-6">{children}</main>
        </div>
      </div>
    </div>
  );
}