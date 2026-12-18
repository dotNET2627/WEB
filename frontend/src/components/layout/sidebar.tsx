"use client";

import { useState, useEffect } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  LogOut,
  Shield,
  User,
  LayoutDashboard,
  CalendarDays,
  Users,
  ClipboardList,
  Pill,
  Package,
  Tag,
  Receipt,
  FileChartColumn,
  Stethoscope,
  Building2,
  Warehouse,
  Boxes,
  PackagePlus,
  PackageMinus,
  Settings,
  Key,
  UserCheck,
  CreditCard,
  BellRing,
} from "lucide-react";
import { SITE } from "@/config/site";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { X } from "lucide-react";

interface NavItem {
  href?: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  requiredPermission?: string;
  anyPermission?: string[];
  superAdminOnly?: boolean;
  children?: NavItem[];
}

const allSections: NavItem[] = [
  { href: "/dashboard", label: "Tổng quan", icon: LayoutDashboard, requiredPermission: "reports.view" },
  { href: "/appointments", label: "Lịch hẹn", icon: CalendarDays, anyPermission: ["appointments.read", "reception.read"] },
  {
    label: "Quản lý Bệnh nhân",
    icon: Users,
    children: [
      { href: "/patients", label: "Bệnh nhân", icon: Users, requiredPermission: "patients.read" },
      { href: "/treatment-plans", label: "Công việc", icon: ClipboardList, requiredPermission: "patients.read" },
      { href: "/prescriptions", label: "Quản lý thuốc", icon: Pill, requiredPermission: "prescriptions.read" },
    ],
  },
  {
    label: "Dịch vụ & Giá",
    icon: Package,
    children: [
      { href: "/services", label: "Danh mục dịch vụ", icon: Package },
      { href: "/promotions", label: "Khuyến mãi", icon: Tag },
    ],
  },
  {
    label: "Tài chính",
    icon: CreditCard,
    children: [
      { href: "/invoices", label: "Hóa đơn & Thu ngân", icon: Receipt, requiredPermission: "invoices.read" },
      { href: "/reports/financial", label: "Báo cáo tài chính", icon: FileChartColumn, requiredPermission: "reports.view" },
      { href: "/reports/doctor-revenue", label: "Doanh thu y bác sĩ", icon: Stethoscope, requiredPermission: "reports.view" },
    ],
  },
  {
    label: "Nhân sự & Chi nhánh",
    icon: Stethoscope,
    children: [
      { href: "/doctors", label: "Bác sĩ & Ca trực", icon: Stethoscope, requiredPermission: "doctors.read" },
      { href: "/clinics", label: "Chi nhánh", icon: Building2, requiredPermission: "clinics.read" },
    ],
  },
  {
    label: "Kho vật tư", icon: Warehouse, requiredPermission: "inventory.read",
    children: [
      { href: "/inventory/items", label: "Danh sách", icon: ClipboardList },
      { href: "/inventory/stock", label: "Tồn kho", icon: Boxes },
      { href: "/inventory/receipts", label: "Nhập kho", icon: PackagePlus },
      { href: "/inventory/issues", label: "Xuất kho", icon: PackageMinus },
    ],
  },
  {
    label: "Hệ thống",
    icon: Settings,
    children: [
      { href: "/settings", label: "Thiết lập", icon: Settings },
      { href: "/settings/change-password", label: "Đổi mật khẩu", icon: Key },
      { href: "/admin/users", label: "Quản trị nhân sự", icon: UserCheck, superAdminOnly: true },
    ],
  },
];

function filterItems(items: NavItem[], hasPermission: (p: string) => boolean, userRoles: string[]): NavItem[] {
  return items
    .map((item) => {
      if (item.superAdminOnly && !userRoles.includes("SuperAdmin")) return null;
      if (item.requiredPermission && !hasPermission(item.requiredPermission)) return null;
      if (item.anyPermission && !item.anyPermission.some(hasPermission)) return null;
      if (item.children) {
        const filteredChildren = filterItems(item.children, hasPermission, userRoles);
        if (filteredChildren.length === 0) return null;
        return { ...item, children: filteredChildren };
      }
      return item;
    })
    .filter((item): item is NavItem => item !== null);
}

function isActive(pathname: string, href?: string): boolean {
  if (!href) return false;
  return pathname === href || (href !== "/dashboard" && pathname.startsWith(href + "/"));
}

function hasActiveChild(pathname: string, children: NavItem[]): boolean {
  return children.some((child) => isActive(pathname, child.href) || (child.children && hasActiveChild(pathname, child.children)));
}

function NavLink({ item, pathname, onClick, depth = 0, collapsed = false }: {
  item: NavItem; pathname: string; onClick: () => void; depth?: number; collapsed?: boolean;
}) {
  const active = isActive(pathname, item.href);
  if (!item.href) return null;
  const Icon = item.icon;
  const isChild = depth > 0;
  const isGrandChild = depth > 1;

  return (
    <Link
      key={item.href}
      href={item.href}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      title={collapsed ? item.label : undefined}
      className={`flex items-center gap-2 rounded-lg transition-colors duration-150 ${
        isChild ? "py-1.5 pr-3" : collapsed ? "px-3 py-2.5" : "px-3 py-2"
      } ${
        active
          ? "bg-brand-soft text-brand"
          : isGrandChild
          ? "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          : isChild
          ? "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
      } ${isGrandChild ? "pl-10" : isChild ? "pl-8" : ""}`}
    >
      {Icon && <Icon className={`shrink-0 ${isChild ? "size-4" : "size-5"} ${active ? "text-brand" : isChild ? "text-slate-400" : "text-slate-500"}`} aria-hidden="true" />}
      <span className={collapsed ? "sr-only" : `truncate ${isGrandChild ? "text-xs font-normal" : isChild ? "text-sm font-normal" : "text-sm font-medium"}`}>
        {item.label}
      </span>
    </Link>
  );
}

function NavGroup({ item, pathname, level, onClick, collapsed }: { item: NavItem; pathname: string; level: number; onClick: () => void; collapsed: boolean }) {
  const [open, setOpen] = useState(hasActiveChild(pathname, item.children || []));
  const children = item.children || [];
  const hasActive = hasActiveChild(pathname, children);
  useEffect(() => {
    if (hasActive) setOpen(true);
  }, [hasActive]);
  const Icon = item.icon;
  const isTopLevel = level === 0;
  const indent = isTopLevel ? 0 : level * 12; // px

  if (collapsed) {
    return (
      <div style={{ marginLeft: indent }}>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
            hasActive
              ? "text-brand bg-brand-soft"
              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
          aria-expanded={open}
          title={item.label}
        >
          {Icon && <Icon className="w-5 h-5 flex-shrink-0" aria-hidden="true" />}
          <span className="sr-only">{item.label}</span>
          {open && <ChevronDown className="w-4 h-4 text-slate-400 ml-auto" />}
        </button>
        {open && (
          <div className="mt-1 space-y-0.5 pl-2 border-l border-slate-200" role="group" aria-label={item.label}>
            {children.map((child) =>
              child.children ? (
                <NavGroup key={child.label || child.href} item={child} pathname={pathname} level={level + 1} onClick={onClick} collapsed={collapsed} />
              ) : (
                <NavLink key={child.href} item={child} pathname={pathname} onClick={onClick} depth={level + 1} />
              )
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ marginLeft: indent }}>
      {/* Group Header */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 transition-all duration-150 ${
          hasActive
            ? "text-brand bg-brand-soft"
            : isTopLevel
            ? "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
            : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
        } ${isTopLevel ? "text-sm font-medium" : "text-xs font-normal"}`}
        aria-expanded={open}
      >
        {Icon && <Icon className={`w-5 h-5 flex-shrink-0 ${hasActive ? "text-brand" : isTopLevel ? "text-slate-500" : "text-slate-400"}`} aria-hidden="true" />}
        <span className={`truncate flex-1 text-left ${isTopLevel ? "" : "text-xs font-normal"}`}>{item.label}</span>
        <span className="ml-auto flex items-center">
          {open ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
        </span>
      </button>

      {/* Children - Indented */}
      {open && (
        <div className="mt-1.5 space-y-1 pl-2" role="group" aria-label={item.label}>
          {children.map((child) => (
            <div key={child.label || child.href} className="relative">
              {child.children ? (
                <NavGroup item={child} pathname={pathname} level={level + 1} onClick={onClick} collapsed={collapsed} />
              ) : (
                <NavLink item={child} pathname={pathname} onClick={onClick} depth={level + 1} />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function UserProfile({ user, onLogout, isLoggingOut, collapsed }: { user: ReturnType<typeof useAuth>["user"]; onLogout: () => void; isLoggingOut: boolean; collapsed: boolean }) {
  const isSuperAdmin = Boolean(
    user?.roles?.some((r: string) => r.toLowerCase() === "superadmin")
  );
  const isClinicAdmin = Boolean(
    user?.roles?.some((r: string) => r.toLowerCase() === "clinicadmin" || r.toLowerCase() === "branchadmin" || r.toLowerCase() === "manager")
  );

  if (collapsed) {
    return (
      <div className="border-t border-slate-200 p-2 shrink-0">
        <button
          type="button"
          onClick={onLogout}
          disabled={isLoggingOut}
          className="flex w-full items-center justify-center gap-2 rounded-lg p-2 border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700 hover:border-slate-300 transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
          aria-label="Đăng xuất"
          title="Đăng xuất"
        >
          <LogOut className="w-5 h-5" />
        </button>
      </div>
    );
  }

  return (
    <div className="border-t border-slate-200 p-3 shrink-0 bg-slate-50/50">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand to-brand/80 flex items-center justify-center flex-shrink-0 shadow-sm">
          <User className="w-5 h-5 text-white" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900 truncate">
            {user?.fullName || "Nhân viên phòng khám"}
          </p>
          <p className="text-xs text-slate-500 truncate mt-0.5">
            {user?.email || "staff@clinic.vn"}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
            {isSuperAdmin && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold bg-cyan-100 text-cyan-700 border border-cyan-200">
                <Shield className="w-3 h-3" />
                <span>SuperAdmin</span>
              </span>
            )}
            {isClinicAdmin && !isSuperAdmin && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold bg-amber-100 text-amber-700 border border-amber-200">
                <span>Quản lý Cơ sở</span>
              </span>
            )}
            <button
              type="button"
              onClick={onLogout}
              disabled={isLoggingOut}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 hover:border-slate-300 transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
              aria-label="Đăng xuất"
              title="Đăng xuất khỏi hệ thống"
            >
              <LogOut className="w-4 h-4 text-slate-400" />
              <span className="hidden sm:inline">{isLoggingOut ? "Đang thoát..." : "Đăng xuất"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SidebarProps {
  collapsed: boolean;
  onCollapseChange: (collapsed: boolean) => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
}

export function Sidebar({ collapsed, onCollapseChange, mobileOpen, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const { hasPermission, user, logout } = useAuth();
  const userRoles = user?.roles || [];
  const [isLoggingOut, setIsLoggingOut] = useState(false);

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

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      await logout("/login");
    } catch {
      setIsLoggingOut(false);
    }
  };

  const visibleSections = filterItems(allSections, hasPermission, userRoles);

  const closeMobile = onMobileClose;

  const renderNav = (compact: boolean) => visibleSections.map((section) =>
    section.children ? (
      <NavGroup key={section.label} item={section} pathname={pathname} level={0} onClick={closeMobile} collapsed={compact} />
    ) : (
      <NavLink key={section.href} item={section} pathname={pathname} onClick={closeMobile} collapsed={compact} />
    )
  );

  return (
    <>
      {/* Desktop Sidebar - fixed, part of flex layout */}
      <aside className={`hidden lg:flex flex-col fixed inset-y-0 left-0 z-40 transition-all duration-300 ease-out bg-white border-r border-slate-200 ${collapsed ? "w-16" : "w-64"}`}>
        {/* Logo - fixed top */}
        <div className="flex-shrink-0 px-4 py-4 border-b border-slate-200 flex items-center justify-between">
          <Link className="flex min-h-11 items-center px-2 text-lg font-semibold tracking-tight truncate" href="/dashboard">
            {collapsed ? <span className="text-brand text-xl">{SITE.name.charAt(0)}</span> : <span className="whitespace-nowrap">{SITE.name}</span>}
          </Link>
          <button
            type="button"
            onClick={() => onCollapseChange(!collapsed)}
            className="flex-shrink-0 flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-all duration-150"
            aria-label={collapsed ? "Mở rộng sidebar" : "Thu gọn sidebar"}
            title={collapsed ? "Mở rộng sidebar" : "Thu gọn sidebar"}
          >
            {collapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
          </button>
        </div>

        {/* Navigation - scrollable area */}
        <nav className="flex-1 overflow-y-auto px-2 py-4 space-y-2" aria-label="Danh mục phòng khám">
          {renderNav(collapsed)}
        </nav>

        {/* User Profile - fixed bottom */}
        <UserProfile user={user} onLogout={handleLogout} isLoggingOut={isLoggingOut} collapsed={collapsed} />
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="lg:hidden">
          <div
            className="fixed inset-0 z-40 bg-black/40"
            aria-hidden="true"
            onClick={onMobileClose}
          />
          <aside className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-white border-r border-slate-200 shadow-overlay" aria-label="Danh mục phòng khám">
            <div className="flex min-h-16 shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4">
              <span className="text-lg font-semibold text-slate-900">Danh mục phòng khám</span>
              <button
                type="button"
                autoFocus
                onClick={onMobileClose}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Đóng danh mục"
              >
                <X size={22} aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-4 space-y-2" aria-label="Danh mục phòng khám">
              {renderNav(false)}
            </nav>
            <div className="shrink-0 border-t border-slate-200 p-4">
              <UserProfile user={user} onLogout={handleLogout} isLoggingOut={isLoggingOut} collapsed={false} />
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
