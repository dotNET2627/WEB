"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";

export function AdminGuard({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();

  const isSuperAdmin = Boolean(
    user &&
      (user.roles?.includes("SuperAdmin") ||
        user.roles?.some((role) => role.toLowerCase() === "superadmin"))
  );

  useEffect(() => {
    if (!isLoading && !isSuperAdmin) {
      router.replace("/admin/login?error=unauthorized");
    }
  }, [isLoading, isSuperAdmin, router]);

  if (isLoading || !isSuperAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg)] p-6">
        <div role="status" aria-live="polite" className="w-full max-w-md rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
          <div className="mb-4 h-2 w-24 rounded-[var(--radius)] bg-[var(--color-primary-soft)]" aria-hidden="true" />
          <h2 className="text-[18px] font-semibold text-[var(--color-text)]">Đang xác thực quyền quản trị…</h2>
          <p className="mt-2 text-[length:var(--text-sm)] leading-relaxed text-[var(--color-text-muted)]">
            Hệ thống đang kiểm tra phiên đăng nhập và vai trò SuperAdmin của tài khoản.
          </p>
          <div className="mt-5 space-y-2" aria-hidden="true">
            <div className="h-3 w-full rounded-[var(--radius)] bg-[var(--color-surface-muted)] motion-safe:animate-pulse" />
            <div className="h-3 w-4/5 rounded-[var(--radius)] bg-[var(--color-surface-muted)] motion-safe:animate-pulse" />
            <div className="h-3 w-2/3 rounded-[var(--radius)] bg-[var(--color-surface-muted)] motion-safe:animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
