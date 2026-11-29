"use client";

import { useEffect, useRef, useState } from "react";
import { requestPortal } from "@/lib/portal-client";

export function usePortalOtpEnabled() {
  const [enabled, setEnabled] = useState<boolean>();

  useEffect(() => {
    const controller = new AbortController();
    void requestPortal<{ enabled: boolean }>("otp", { signal: controller.signal })
      .then((status) => {
        if (!controller.signal.aborted) setEnabled(status.enabled);
      })
      .catch(() => {
        if (!controller.signal.aborted) setEnabled(false);
      });
    return () => controller.abort();
  }, []);

  return enabled;
}

export function OtpLinkForm() {
  const input = useRef<HTMLInputElement>(null);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (phone) input.current?.focus();
  }, [phone]);

  useEffect(() => {
    if (!retry) return;
    const timer = setTimeout(() => setRetry((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [retry]);

  async function sendCode() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/portal/otp/request", { method: "POST", cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 429 && typeof data?.cooldownSeconds === "number") setRetry(data.cooldownSeconds);
        throw new Error(data?.detail || data?.error || "Chưa thể gửi mã. Hãy thử lại sau.");
      }
      setCode("");
      setPhone(data?.phoneMasked ?? "");
      setRetry(data?.cooldownSeconds ?? 60);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Chưa thể gửi mã.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3" onSubmit={async (event) => {
      event.preventDefault();
      if (busy || code.length !== 6) return;
      setBusy(true);
      setError("");
      try {
        await requestPortal<void>("otp/verify", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ otp: code })
        });
        window.location.replace("/portal/dashboard");
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Chưa thể xác thực mã.");
        setBusy(false);
      }
    }}>
      {phone && (
        <>
          <p className="text-sm text-slate-700">Nhập mã SMS gửi đến <strong>{phone}</strong>.</p>
          <label htmlFor="link-otp-code" className="block text-sm font-semibold">Mã xác thực gồm 6 chữ số</label>
          <input ref={input} id="link-otp-code" className="min-h-11 w-full max-w-64 rounded-lg border border-slate-300 px-3 text-base tracking-widest focus-visible:outline-2 focus-visible:outline-teal-700"
            value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {phone && <button type="submit" disabled={busy || code.length !== 6}
          className="min-h-11 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-60">
          Xác nhận liên kết
        </button>}
        <button type="button" disabled={busy || retry > 0} onClick={sendCode}
          className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60">
          {retry ? `Gửi lại sau ${retry}s` : phone ? "Gửi lại mã" : "Gửi mã đến số trên hồ sơ"}
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
    </form>
  );
}
