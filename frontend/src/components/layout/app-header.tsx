"use client";

import React from "react";
import { Menu } from "lucide-react";
import { ClinicSwitcher } from "@/components/layout/clinic-switcher";
import { NotificationBell } from "@/components/layout/notification-bell";

export function AppHeader({ onOpenMenu }: { onOpenMenu?: () => void }) {
  return (
    <header className="flex min-h-16 items-center justify-between gap-2 py-2 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 md:px-6">
      {/* Trái: menu (mobile) + Clinic Switcher */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {onOpenMenu && (
          <button
            type="button"
            onClick={onOpenMenu}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
            aria-label="Mở danh mục phòng khám"
          >
            <Menu size={22} aria-hidden="true" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <ClinicSwitcher />
        </div>
      </div>

      {/* Phải: Chuông thông báo */}
      <div className="flex shrink-0 items-center gap-3 md:gap-4">
        <NotificationBell />
      </div>
    </header>
  );
}
