"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";

interface NavItem {
  href: string;
  label: string;
  requiredPermission?: string;
  superAdminOnly?: boolean;
}

const allItems: NavItem[] = [
  { href: "/dashboard", label: "Tổng quan", requiredPermission: "reports.view" },
  { href: "/doctor/workspace", label: "Bàn khám bác sĩ", requiredPermission: "appointments.treat" },
  { href: "/reception", label: "Tiếp đón & Check-in" },
  { href: "/patients", label: "Bệnh nhân" },
  { href: "/appointments", label: "Lịch hẹn" },
  { href: "/treatment-plans", label: "Phác đồ điều trị" },
  { href: "/services", label: "Danh mục dịch vụ" },
  { href: "/promotions", label: "Khuyến mãi" },
  { href: "/prescriptions", label: "Đơn thuốc", requiredPermission: "prescriptions.read" },
  { href: "/invoices", label: "Hóa đơn & Thu ngân" },
  { href: "/doctors", label: "Bác sĩ & Ca trực" },
  { href: "/clinics", label: "Chi nhánh" },
  { href: "/inventory", label: "Kho vật tư" },
  { href: "/insurance", label: "Bảo hiểm" },
  { href: "/reports/financial", label: "Báo cáo tài chính" },
  { href: "/cashier-shifts", label: "Chốt ca thu ngân" },
  { href: "/settings", label: "Thiết lập" },
  { href: "/admin/users", label: "Quản trị nhân sự", superAdminOnly: true }
];

export function Sidebar() {
  const pathname = usePathname();
  const { hasPermission, user } = useAuth();

  const visibleItems = allItems.filter((item) => {
    if (item.superAdminOnly && !user?.roles?.includes("SuperAdmin")) return false;
    return !item.requiredPermission || hasPermission(item.requiredPermission);
  });

  return (
    <aside className="border-b border-[var(--border)] bg-slate-950 p-4 text-slate-100 lg:min-h-screen lg:border-b-0 lg:border-r">
      <Link className="mb-8 block px-3 text-lg font-bold" href="/dashboard">
        Dental<span className="text-blue-400">Care</span>
      </Link>
      <nav className="flex gap-1 overflow-x-auto lg:flex-col">
        {visibleItems.map((item) => {
          const active =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));

          return (
            <Link
              key={item.href}
              className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm transition ${
                active
                  ? "bg-blue-600 text-white font-semibold"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
              href={item.href}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
