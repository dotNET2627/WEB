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
    return <p role="status" className="grid min-h-screen place-items-center bg-white text-sm text-slate-600">Đang tải…</p>;
  }

  const rule = requiredPermission(pathname);
  const allowed = !rule ||
    (rule.allOf?.every(hasPermission) ?? true) &&
    (rule.anyOf?.some(hasPermission) ?? true);
  if (!allowed) {
    return (
      <main id="main-content" className="grid min-h-screen place-items-center bg-slate-50 p-6">
        <p role="alert" className="max-w-md rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-center text-sm text-amber-900">
          Bạn chưa có quyền truy cập trang này. Liên hệ quản trị viên để được cấp quyền.
        </p>
      </main>
    );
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