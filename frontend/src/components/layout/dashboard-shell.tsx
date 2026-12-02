"use client";

import { AppHeader } from "@/components/layout/app-header";
import { Sidebar } from "@/components/layout/sidebar";
import { useAuth } from "@/hooks/useAuth";

export function DashboardShell({ children }: Readonly<{ children: React.ReactNode }>) {
  const { isLoading } = useAuth();

  // Chờ khôi phục phiên trước khi mount trang con để tránh gọi API khi chưa có access token.
  if (isLoading) {
    return <p role="status" className="grid min-h-screen place-items-center bg-white text-sm text-slate-600">Đang tải…</p>;
  }

  return (
    <div className="min-h-screen bg-[var(--background)] lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <Sidebar />
      <div className="min-w-0">
        <AppHeader />
        <main id="main-content" className="mx-auto min-w-0 max-w-7xl p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
