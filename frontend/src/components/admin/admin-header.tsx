"use client";

import { useState } from "react";
import { Loader2, LogOut, Menu } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { ClinicSwitcher } from "@/components/layout/clinic-switcher";

export function AdminHeader({ onOpenMobile }: { onOpenMobile: () => void }) {
  const { user, logout } = useAuth();
  const [busy, setBusy] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 md:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" onClick={onOpenMobile} aria-haspopup="dialog" aria-label="Mở danh mục quản trị"
          className="ui-button size-11 shrink-0 px-0 lg:hidden">
          <Menu size={19} aria-hidden="true" />
        </button>
        <ClinicSwitcher />
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {user && (
          <div className="hidden max-w-64 truncate text-right md:block">
            <p className="truncate text-sm font-semibold">{user.fullName}</p>
            <p className="truncate text-xs text-slate-600">{user.email}</p>
          </div>
        )}
        <button type="button" className="ui-button px-2.5 sm:px-3" aria-label="Đăng xuất" disabled={busy}
          onClick={async () => {
            setBusy(true);
            try { await logout("/admin/login"); } finally { setBusy(false); }
          }}>
          {busy ? <Loader2 size={16} className="motion-safe:animate-spin" aria-hidden="true" /> : <LogOut size={16} aria-hidden="true" />}
          <span className="hidden sm:inline">{busy ? "Đang thoát…" : "Đăng xuất"}</span>
        </button>
      </div>
    </header>
  );
}
