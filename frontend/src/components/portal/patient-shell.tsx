"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";
import { requestPortal } from "@/lib/portal-client";

export function PatientShell({ children }: { children: ReactNode }) {
  const [error, setError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  const logout = async () => {
    setError("");
    setLoggingOut(true);
    try {
      await requestPortal("session", { method: "DELETE" });
      window.location.replace("/portal/login");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Chưa thể đăng xuất.");
      setLoggingOut(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Link href="/portal/dashboard" className="font-semibold tracking-tight text-teal-900">DentalCare</Link>
          <button type="button" onClick={logout} disabled={loggingOut}
            className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-medium hover:bg-slate-50 disabled:opacity-60">
            <LogOut size={16} aria-hidden="true" />
            {loggingOut ? "Đang đăng xuất…" : "Đăng xuất"}
          </button>
        </div>
        {error && <p className="mx-auto max-w-6xl px-4 pb-3 text-sm text-rose-800 sm:px-8" role="alert">{error}</p>}
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-12">{children}</main>
    </div>
  );
}
