"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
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
      tone={admin ? "admin" : "default"}
      aside={admin ? (
        <ul className="space-y-2">
          {[
            "Quản lý chi nhánh, giờ mở cửa và trạng thái vận hành.",
            "Phân quyền nhân sự theo vai trò và từng chi nhánh.",
            "Theo dõi thao tác nhạy cảm trong nhật ký kiểm toán."
          ].map((item) => (
            <li key={item} className="flex items-start gap-2">
              <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : undefined}
    >
      {searchParams.get("passwordChanged") === "1" && (
        <p className="mb-4 rounded-[var(--radius)] bg-[var(--status-success-bg)] p-3 text-[var(--text-sm)] text-[var(--status-success-fg)]" role="status">Đã đổi mật khẩu. Hãy đăng nhập bằng mật khẩu mới.</p>
      )}
      {message && <p className="mb-4 rounded-[var(--radius)] border border-[var(--color-danger)] bg-[var(--status-danger-bg)] p-3 text-[var(--text-sm)] text-[var(--status-danger-fg)]" role="alert">{message}</p>}
      <form onSubmit={submit} className="space-y-4" aria-busy={busy}>
        <div>
          <label className="mb-1.5 block text-sm font-semibold" htmlFor="staff-email">Email</label>
          <input className="ui-field" id="staff-email" name="email" type="email" autoComplete="username" spellCheck={false} value={email} onChange={(event) => setEmail(event.target.value)} required />
        </div>
        <div>
          <label className="mb-1.5 block text-sm font-semibold" htmlFor="staff-password">Mật khẩu</label>
          <div className="relative">
            <input className="ui-field pr-12" id="staff-password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password"
              value={password} onChange={(event) => setPassword(event.target.value)} required />
            <button type="button" className="absolute inset-y-0 right-0 grid h-11 w-11 place-items-center rounded-[var(--radius)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)]"
              onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}>
              {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <label className="inline-flex items-center gap-2">
            <input className="size-4 accent-brand" name="rememberMe" type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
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
    </AccessPage>
  );
}

export function CredentialsLogin({ admin = false }: { admin?: boolean }) {
  return <Suspense fallback={<AccessLoading />}><CredentialsForm admin={admin} /></Suspense>;
}
