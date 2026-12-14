"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { portalAuthPath, portalDestination } from "@/lib/portal-auth";
import { requestPortal } from "@/lib/portal-client";
import { Mail } from "lucide-react";

function EmailCodeRequest({ disabled, onSent }: { disabled: boolean; onSent: () => void }) {
  const [sending, setSending] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!remaining) return;
    const timer = window.setTimeout(() => setRemaining(remaining - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || disabled || remaining) return;
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setSending(true);
    setError("");
    setSent(false);
    try {
      await requestPortal("email/code", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }),
      });
      setSent(true);
      setRemaining(60);
      onSent();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chưa gửi được mã. Vui lòng thử lại.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={send} className="mb-5 space-y-2" aria-busy={sending}>
      <label htmlFor="portal-email" className="block text-sm font-semibold">Email đăng nhập</label>
      <div className="flex flex-wrap gap-2">
        <input id="portal-email" name="email" type="email" required autoComplete="email" maxLength={254}
          disabled={disabled || sending} placeholder="ban@gmail.com" aria-describedby="portal-email-hint"
          onChange={() => { setError(""); setSent(false); }} className="ui-field min-w-0 flex-[1_1_12rem]" />
        <button type="submit" disabled={disabled || sending || remaining > 0}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-teal-700 bg-teal-50 px-3 text-sm font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-60">
          <Mail size={16} aria-hidden />{sending ? "Đang gửi…" : remaining ? `Gửi lại (${remaining}s)` : sent ? "Gửi lại mã" : "Lấy mã"}
        </button>
      </div>
      <p id="portal-email-hint" className="text-sm text-slate-600">Dùng email đã được phòng khám xác nhận. Mã có hiệu lực 15 phút.</p>
      {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
      {sent && <p role="status" className="text-sm font-medium text-teal-800">Đã gửi mã 12 ký tự. Hãy kiểm tra hộp thư đến và thư rác.</p>}
    </form>
  );
}

export function PortalCodeForm({ linkAccount = false, returnUrl }: { linkAccount?: boolean; returnUrl?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"submit" | "logout">();

  useEffect(() => {
    const readInvitation = () => {
      if (!window.location.hash) return;
      const code = new URLSearchParams(window.location.hash.slice(1)).get("code");
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      if (input.current && code && /^[0-9a-f]{64}$/i.test(code)) input.current.value = code;
    };
    readInvitation();
    window.addEventListener("hashchange", readInvitation);
    return () => window.removeEventListener("hashchange", readInvitation);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy("submit");
    try {
      await requestPortal("session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: input.current?.value.trim(), linkAccount }),
      });
      window.location.replace(portalDestination(returnUrl));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chưa thể xác minh mã phòng khám.");
      setBusy(undefined);
      input.current?.focus();
    }
  }

  async function logout() {
    setError("");
    setBusy("logout");
    try {
      await requestPortal("session", { method: "DELETE" });
      window.location.replace(portalAuthPath("login", returnUrl));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chưa thể đăng xuất.");
      setBusy(undefined);
    }
  }

  return (
    <>
    {linkAccount && <EmailCodeRequest disabled={Boolean(busy)} onSent={() => {
      setError("");
      if (input.current) { input.current.value = ""; input.current.focus(); }
    }} />}
    <form className="space-y-4" aria-busy={Boolean(busy)} onSubmit={submit}>
      <label htmlFor="portal-code" className="block text-sm font-semibold">Mã kích hoạt</label>
      <input ref={input} id="portal-code" name="code" type="password" required autoComplete="one-time-code" spellCheck={false}
        maxLength={64} aria-invalid={Boolean(error) || undefined} aria-describedby={error ? "portal-code-error" : undefined}
        className="ui-field" onChange={() => error && setError("")} />
      {error && <p id="portal-code-error" className="text-sm text-rose-800" role="alert">{error}</p>}
      <button disabled={Boolean(busy)} className="ui-button-primary w-full" type="submit">
        {busy === "submit" ? "Đang xác minh…" : linkAccount ? "Liên kết hồ sơ" : "Mở hồ sơ của tôi"}
      </button>
      {linkAccount && (
        <button type="button" className="ui-button w-full" disabled={Boolean(busy)} onClick={logout}>
          {busy === "logout" ? "Đang đăng xuất…" : "Đăng xuất"}
        </button>
      )}
    </form>
    </>
  );
}
