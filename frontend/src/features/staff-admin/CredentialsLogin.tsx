"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { AccessLoading, AccessPage } from "@/components/ui/access-page";
import { useAuth } from "@/hooks/useAuth";

function CredentialsForm({ admin }: { admin: boolean }) {
  const searchParams = useSearchParams();
  const { login, logout } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initialError = admin && searchParams.get("error") === "unauthorized" ? "Tài khoản không có quyền quản trị hoặc phiên đã kết thúc." : "";
  const message = error ?? initialError;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");

    try {
      const user = await login({ email: email.trim(), password, rememberMe });
      if (admin && !user?.roles?.some((role) => role.toLowerCase() === "superadmin")) {
        await logout("/admin/login?error=unauthorized");
        return;
      }

      const fallback = admin ? "/admin/dashboard" : "/dashboard";
      const rawDestination = searchParams.get("returnUrl");
      const destination = new URL(rawDestination?.startsWith("/") ? rawDestination : fallback, window.location.origin);
      const allowed = destination.origin === window.location.origin && (!admin || destination.pathname.startsWith("/admin/"));
      window.location.assign(allowed ? destination.href : fallback);
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Không thể đăng nhập. Vui lòng thử lại.");
      setBusy(false);
    }
  }

  return (
    <AccessPage
      label={admin ? "Khu vực quản trị" : "Nhân viên phòng khám"}
      title={admin ? "Đăng nhập quản trị" : "Đăng nhập nhân viên"}
      description={admin ? "Dùng tài khoản SuperAdmin để quản lý chi nhánh, phân quyền và nhật ký kiểm toán." : "Dùng tài khoản do phòng khám cấp để mở lịch làm việc và hồ sơ tại chi nhánh của bạn."}
      backHref={admin ? "/login" : "/portal"}
      backLabel={admin ? "Cổng nhân viên" : "Cổng bệnh nhân"}
    >
      {searchParams.get("passwordChanged") === "1" && (
        <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900" role="status">Đã đổi mật khẩu. Hãy đăng nhập bằng mật khẩu mới.</p>
      )}
      {message && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{message}</p>}
      <form onSubmit={submit} className="space-y-4" aria-busy={busy}>
        <div>
          <label className="mb-1.5 block text-sm font-semibold" htmlFor="staff-email">Email</label>
          <input className="ui-field" id="staff-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-semibold" htmlFor="staff-password">Mật khẩu</label>
          <div className="relative">
            <input className="ui-field pr-12" id="staff-password" type={showPassword ? "text" : "password"} autoComplete="current-password"
              value={password} onChange={(event) => setPassword(event.target.value)} required />
            <button type="button" className="absolute inset-y-1 right-1 grid w-10 place-items-center rounded-md text-slate-600 hover:bg-slate-100"
              onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}>
              {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <label className="inline-flex items-center gap-2">
            <input className="size-4 accent-brand" type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
            Ghi nhớ đăng nhập
          </label>
          {process.env.NODE_ENV !== "production" && (
            <button type="button" className="font-medium text-brand underline" onClick={() => { setEmail("admin@clinic.vn"); setPassword("Password123!"); setError(""); }}>
              Dùng tài khoản mẫu
            </button>
          )}
        </div>
        <button className="ui-button-primary w-full" type="submit" disabled={busy}>
          {busy && <Loader2 size={16} className="motion-safe:animate-spin" aria-hidden="true" />} {busy ? "Đang đăng nhập…" : "Đăng nhập"}
        </button>
      </form>
      {!admin && <Link href="/admin/login" className="mt-5 inline-flex min-h-11 items-center text-sm font-medium text-brand hover:underline">Đăng nhập quản trị</Link>}
    </AccessPage>
  );
}

export function CredentialsLogin({ admin = false }: { admin?: boolean }) {
  return <Suspense fallback={<AccessLoading />}><CredentialsForm admin={admin} /></Suspense>;
}
