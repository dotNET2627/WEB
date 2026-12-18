"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, ChevronRight, Loader2, LogOut, Menu } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

const pageLabels: Record<string, string> = {
  "/admin/dashboard": "Tổng quan",
  "/admin/users": "Nhân sự",
  "/admin/roles": "Vai trò & phân quyền",
  "/admin/audit-logs": "Nhật ký kiểm toán",
  "/admin/clinics": "Chi nhánh",
  "/admin/settings": "Thiết lập"
};

export function AdminHeader({ onOpenMobile }: { onOpenMobile: () => void }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const pageLabel = pageLabels[pathname] ?? "Quản trị";

  return (
    <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-2 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 md:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenMobile}
          aria-haspopup="dialog"
          aria-label="Mở danh mục quản trị"
          className="ui-button size-11 shrink-0 px-0 lg:hidden"
        >
          <Menu size={19} aria-hidden="true" />
        </button>
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[length:var(--text-sm)] text-[var(--color-text-muted)]">
          <Link href="/admin/dashboard" className="hidden hover:text-[var(--color-text)] sm:inline">Quản trị</Link>
          <ChevronRight size={14} className="hidden shrink-0 sm:block" aria-hidden="true" />
          <span className="truncate font-medium text-[var(--color-text)]">{pageLabel}</span>
        </nav>
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-[var(--radius)] bg-[var(--color-primary-soft)] px-2.5 py-1 text-[length:var(--text-xs)] font-semibold text-[var(--color-primary)]">
          <Building2 size={14} aria-hidden="true" />
          Toàn chuỗi
        </span>
        {user && (
          <div className="hidden max-w-56 truncate text-right md:block">
            <p className="truncate text-[length:var(--text-sm)] font-semibold text-[var(--color-text)]">{user.fullName}</p>
            <p className="truncate text-[length:var(--text-xs)] text-[var(--color-text-muted)]">{user.email}</p>
          </div>
        )}
        <button
          type="button"
          className="ui-button px-2.5 sm:px-3"
          aria-label="Đăng xuất"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try { await logout("/admin/login"); } finally { setBusy(false); }
          }}
        >
          {busy ? <Loader2 size={16} className="motion-safe:animate-spin" aria-hidden="true" /> : <LogOut size={16} aria-hidden="true" />}
          <span className="hidden sm:inline">{busy ? "Đang thoát…" : "Đăng xuất"}</span>
        </button>
      </div>
    </header>
  );
}
