"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { portalAuthPath, portalDestination } from "@/lib/portal-auth";
import { requestPortal } from "@/lib/portal-client";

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
    <form className="space-y-4" aria-busy={Boolean(busy)} onSubmit={submit}>
      <label htmlFor="portal-code" className="block text-sm font-semibold">Mã kích hoạt</label>
      <input ref={input} id="portal-code" name="code" type="password" required autoComplete="off" spellCheck={false}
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
  );
}
