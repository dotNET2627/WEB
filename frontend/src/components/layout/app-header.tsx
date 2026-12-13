"use client";

import React, { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { ClinicSwitcher } from "@/components/layout/clinic-switcher";
import { NotificationBell } from "@/components/layout/notification-bell";

export function AppHeader() {
  return (
    <header className="flex min-h-16 items-center justify-between gap-2 py-2 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 md:px-6">
      {/* Trái: Clinic Switcher (Phân quyền: SuperAdmin đổi được, Clinic Admin cố định 1 chi nhánh) */}
      <div className="min-w-0 flex-1">
        <ClinicSwitcher />
      </div>

      {/* Phải: Chuông thông báo */}
      <div className="flex shrink-0 items-center gap-3 md:gap-4">
        <NotificationBell />
      </div>
    </header>
  );
}
