"use client";

import React from "react";
import { Menu } from "lucide-react";
import { ClinicSwitcher } from "@/components/layout/clinic-switcher";
import { NotificationBell } from "@/components/layout/notification-bell";

export function AppHeader({ onOpenMenu }: { onOpenMenu?: () => void }) {
  return (
    <header className="sticky top-0 z-30 flex min-h-[var(--topbar-h)] items-center justify-between gap-2 border-b border-[var(--color-border)] bg-[var(--color-surface)]/95 px-4 py-2 backdrop-blur-xs md:px-6">
      {/* Trái: menu (mobile) + Clinic Switcher */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {onOpenMenu && (
          <button
            type="button"
            onClick={onOpenMenu}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-transparent text-[var(--color-text-muted)] transition-colors hover:border-[var(--color-border)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-text)] lg:hidden"
            aria-label="Mở danh mục phòng khám"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <ClinicSwitcher />
        </div>
      </div>

      {/* Phải: Chuông thông báo */}
      <div className="flex shrink-0 items-center gap-2.5 md:gap-3">
        <NotificationBell />
      </div>
    </header>
  );
}
