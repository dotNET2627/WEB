"use client";

import { useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { portalDestination, type PortalAuthMode } from "@/lib/portal-auth";
import { requestPortal } from "@/lib/portal-client";

export function PatientCredentialsForm({ mode, returnUrl }: { mode: PortalAuthMode; returnUrl: string }) {
  const registering = mode === "register";
  const confirmRef = useRef<HTMLInputElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldError, setFieldError] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirmPassword = String(form.get("confirmPassword") ?? "");
    if (registering && password !== confirmPassword) {
      setError("Mật khẩu xác nhận chưa khớp. Vui lòng nhập lại.");
      setFieldError(true);
      confirmRef.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    setFieldError(false);
    try {
      await requestPortal("email", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation: mode, email: String(form.get("email") ?? "").trim(), password,
          ...(registering ? { fullName: String(form.get("fullName") ?? "").trim(), confirmPassword } : {}) }),
      });
      window.location.replace(portalDestination(returnUrl));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chưa thể đăng nhập. Vui lòng thử lại.");
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={submit} aria-busy={busy}>
      {registering && <div>
        <label htmlFor="patient-name" className="mb-1.5 block text-sm font-semibold">Họ và tên</label>
        <input id="patient-name" name="fullName" autoComplete="name" maxLength={150} required className="ui-field" disabled={busy} />
      </div>}
      <div>
        <label htmlFor="patient-email" className="mb-1.5 block text-sm font-semibold">Email</label>
        <input id="patient-email" name="email" type="email" autoComplete="username" spellCheck={false} maxLength={254} required className="ui-field" disabled={busy} />
      </div>
      <div>
        <label htmlFor="patient-password" className="mb-1.5 block text-sm font-semibold">Mật khẩu</label>
        <div className="relative">
          <input id="patient-password" name="password" type={showPassword ? "text" : "password"} required
            autoComplete={registering ? "new-password" : "current-password"} minLength={registering ? 12 : undefined}
            maxLength={128} aria-invalid={fieldError || undefined}
            aria-describedby={[registering ? "patient-password-help" : null, fieldError ? "patient-form-error" : null].filter(Boolean).join(" ") || undefined}
            className="ui-field pr-12" disabled={busy}
            onChange={() => { if (fieldError) { setFieldError(false); setError(""); } }} />
          <button type="button" onClick={() => setShowPassword(!showPassword)}
            className="absolute inset-y-0 right-0 grid h-11 w-11 place-items-center rounded-md text-slate-600 hover:bg-slate-100"
            aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}>
            {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
        {registering && <p id="patient-password-help" className="mt-1.5 text-sm text-slate-600">Dùng từ 12 đến 128 ký tự.</p>}
      </div>
      {registering && <div>
        <label htmlFor="patient-confirm" className="mb-1.5 block text-sm font-semibold">Xác nhận mật khẩu</label>
        <input id="patient-confirm" name="confirmPassword" type={showPassword ? "text" : "password"} required
          ref={confirmRef} autoComplete="new-password" minLength={12} maxLength={128}
          aria-invalid={fieldError || undefined} aria-describedby={fieldError ? "patient-form-error" : undefined}
          className="ui-field" disabled={busy} onChange={() => { if (fieldError) { setFieldError(false); setError(""); } }} />
      </div>}
      {error && <p id="patient-form-error" role="alert" className="text-sm text-rose-800">{error}</p>}
      <button type="submit" className="ui-button-primary w-full" disabled={busy}>
        {busy && <Loader2 size={17} className="motion-safe:animate-spin" aria-hidden="true" />}
        {busy ? "Đang xử lý…" : registering ? "Đăng ký tài khoản" : "Đăng nhập"}
      </button>
    </form>
  );
}
