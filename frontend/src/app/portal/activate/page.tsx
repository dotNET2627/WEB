"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { requestPortal } from "@/lib/portal-client";
import { useGooglePortalEnabled } from "@/features/portal/GooglePortalSignIn";
import { usePortalOtpEnabled } from "@/features/portal/OtpLinkForm";

export default function ActivatePage() {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const googleEnabled = useGooglePortalEnabled();
  const otpEnabled = usePortalOtpEnabled();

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

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 p-5 text-slate-900">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <Link href="/portal" className="text-sm font-semibold text-teal-800 underline-offset-4 hover:underline">DentalCare</Link>
        <KeyRound size={28} className="mb-4 mt-8 text-teal-700" aria-hidden="true" />
        <h1 className="text-2xl font-semibold tracking-tight">Kích hoạt cổng bệnh nhân</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Nhập mã do phòng khám cấp. Mỗi mã có hiệu lực 15 phút và dùng được một lần.
        </p>
        <form className="mt-6 space-y-4" onSubmit={async (event) => {
          event.preventDefault();
          const code = input.current?.value.trim() ?? "";
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          const linkGoogle = googleEnabled === true && submitter?.getAttribute("value") === "google";
          const linkOtp = otpEnabled === true && submitter?.getAttribute("value") === "otp";
          setError("");
          setSubmitting(true);
          try {
            await requestPortal("session", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ code, linkGoogle, linkOtp })
            });
            window.location.replace(linkGoogle ? "/portal/connect-google" : linkOtp ? "/portal/connect-otp" : "/portal/dashboard");
          } catch (error) {
            setError(error instanceof Error ? error.message : "Chưa thể kích hoạt cổng bệnh nhân.");
            setSubmitting(false);
          }
        }}>
          <label htmlFor="portal-code" className="block text-sm font-semibold">Mã kích hoạt</label>
          <input ref={input} id="portal-code" type="password" required autoComplete="off" spellCheck={false}
            className="w-full rounded-xl border border-slate-300 p-3 text-sm focus-visible:outline-2 focus-visible:outline-teal-700" />
          {error && <p className="text-sm text-rose-800" role="alert">{error}</p>}
          <button disabled={submitting} className="min-h-11 w-full rounded-xl bg-teal-800 px-4 text-sm font-semibold text-white hover:bg-teal-900 disabled:opacity-60">
            {submitting ? "Đang xác minh…" : "Mở hồ sơ của tôi"}
          </button>
          {googleEnabled && (
            <button type="submit" value="google" disabled={submitting}
              className="min-h-11 w-full rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60">
              Mở hồ sơ và liên kết Google
            </button>
          )}
          {otpEnabled && (
            <button type="submit" value="otp" disabled={submitting}
              className="min-h-11 w-full rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60">
              Mở hồ sơ và liên kết số điện thoại
            </button>
          )}
        </form>
        <p className="mt-5 text-sm text-slate-600">Cần mã mới? Hãy liên hệ nơi bạn đăng ký khám.</p>
      </section>
    </main>
  );
}
