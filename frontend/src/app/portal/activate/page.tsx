"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AccessPage } from "@/components/ui/access-page";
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
    <AccessPage label="Cổng bệnh nhân" title="Kích hoạt cổng bệnh nhân"
      description="Nhập mã do phòng khám cấp. Mỗi mã có hiệu lực 15 phút và dùng được một lần."
      backHref="/portal/login" backLabel="Đăng nhập sổ khám">
        <form className="space-y-4" aria-busy={submitting} onSubmit={async (event) => {
          event.preventDefault();
          if (submitting) return;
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
            className="ui-field" />
          {error && <p className="text-sm text-rose-800" role="alert">{error}</p>}
          <button disabled={submitting} className="ui-button-primary w-full" type="submit">
            {submitting ? "Đang xác minh…" : "Mở hồ sơ của tôi"}
          </button>
          {googleEnabled && (
            <button type="submit" value="google" disabled={submitting}
              className="ui-button w-full">
              Mở hồ sơ và liên kết Google
            </button>
          )}
          {otpEnabled && (
            <button type="submit" value="otp" disabled={submitting}
              className="ui-button w-full">
              Mở hồ sơ và liên kết số điện thoại
            </button>
          )}
        </form>
      <Link href="/portal#ho-tro" className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-brand hover:underline">Cần mã mới?</Link>
    </AccessPage>
  );
}
