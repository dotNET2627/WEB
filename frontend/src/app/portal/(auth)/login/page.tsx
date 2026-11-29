"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Loader2, RotateCcw } from "lucide-react";
import { GooglePortalSignIn, useGooglePortalEnabled } from "@/features/portal/GooglePortalSignIn";
import { validateVietnamesePhone, maskPhoneDisplay } from "@/lib/phone-utils";
import { AccessLoading, AccessPage } from "@/components/ui/access-page";
import { usePortalOtpEnabled } from "@/features/portal/OtpLinkForm";

function PatientLoginForm() {
  const searchParams = useSearchParams();
  const rawReturnUrl = searchParams.get("returnUrl");
  const returnUrl = rawReturnUrl === "/portal/booking" ? rawReturnUrl : "/portal/dashboard";

  const googleEnabled = useGooglePortalEnabled();
  const otpEnabled = usePortalOtpEnabled();

  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [maskedPhone, setMaskedPhone] = useState("");
  const [consentAgreed, setConsentAgreed] = useState(false);
  const [otpDigits, setOtpDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [genericNotice, setGenericNotice] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);

  const otpInputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const checkboxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const errorParam = searchParams.get("error");
    if (errorParam === "unauthorized") {
      setErrorMessage("Vui lòng xác thực số điện thoại để truy cập hồ sơ.");
    }
  }, [searchParams]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isLoading || countdown > 0) return;

    if (!consentAgreed) {
      setErrorMessage("Vui lòng xác nhận đồng ý nhận mã qua SMS.");
      checkboxRef.current?.focus();
      return;
    }

    const phoneValidation = validateVietnamesePhone(phoneNumber);
    if (!phoneValidation.isValid) {
      setErrorMessage("Số điện thoại chưa đúng. Ví dụ: 0912 345 678.");
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setGenericNotice(null);

    try {
      const response = await fetch("/api/auth/patient/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneNumber: phoneValidation.normalizedPhone
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 429) {
          if (data?.cooldownSeconds) {
            setCountdown(data.cooldownSeconds);
          }
          throw new Error(data.error || "Bạn đã yêu cầu gửi mã quá nhiều lần. Hãy thử lại sau 15 phút.");
        }
        throw new Error(data.detail || data.error || "Không thể gửi mã. Vui lòng thử lại sau.");
      }

      setMaskedPhone(data.phoneMasked || maskPhoneDisplay(phoneValidation.normalizedPhone));
      setGenericNotice(data.message);
      setStep("otp");
      setCountdown(data.cooldownSeconds ?? 60);
      setOtpDigits(["", "", "", "", "", ""]);
      setTimeout(() => {
        otpInputsRef.current[0]?.focus();
      }, 100);
    } catch (err) {
      if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Đã xảy ra lỗi khi gửi mã. Vui lòng thử lại.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleOtpChange = (index: number, val: string) => {
    const clean = val.replace(/\D/g, "");
    const newDigits = [...otpDigits];
    newDigits[index] = clean.slice(-1) || "";
    setOtpDigits(newDigits);

    if (clean && index < 5) {
      otpInputsRef.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otpDigits[index] && index > 0) {
      otpInputsRef.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (pasted) {
      const newDigits = [...otpDigits];
      for (let i = 0; i < 6; i++) {
        newDigits[i] = pasted[i] || "";
      }
      setOtpDigits(newDigits);
      const nextFocus = Math.min(pasted.length, 5);
      otpInputsRef.current[nextFocus]?.focus();
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const fullOtp = otpDigits.join("").trim();
    if (fullOtp.length !== 6) {
      setErrorMessage("Vui lòng nhập đủ 6 chữ số mã xác thực OTP.");
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/auth/patient/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ otp: fullOtp })
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail || "Mã xác thực không hợp lệ hoặc đã hết hạn.");
      }
      window.location.replace(returnUrl);
    } catch (err) {
      if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Mã xác thực không chính xác hoặc đã hết hiệu lực.");
      }
      setIsLoading(false);
    }
  };

  return (
    <AccessPage
      label="Cổng bệnh nhân"
      title={step === "otp" ? "Xác thực mã bảo mật" : "Đăng nhập sổ khám"}
      description={step === "otp" ? "Nhập sáu chữ số trong tin nhắn để vào sổ khám." : "Dùng mã được cấp tại phòng khám hoặc phương thức đã liên kết với hồ sơ của bạn."}
      backLabel="Về cổng bệnh nhân"
    >
      {errorMessage && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{errorMessage}</p>}

      {step === "phone" ? (
        <div className="space-y-4">
          <Link href="/portal/activate" className="ui-button-primary w-full">
            Nhập mã phòng khám cấp <ArrowRight size={16} aria-hidden="true" />
          </Link>
          {googleEnabled && <GooglePortalSignIn />}
          {otpEnabled && (
            <form onSubmit={handleSendOtp} className="space-y-4 border-t border-slate-200 pt-5" aria-busy={isLoading}>
              <div>
                <label htmlFor="patient-phone" className="mb-1.5 block text-sm font-semibold">Số điện thoại đã liên kết</label>
                <input id="patient-phone" type="tel" inputMode="tel" autoComplete="tel" value={phoneNumber} required
                  onChange={(event) => setPhoneNumber(event.target.value)} placeholder="0912 345 678" className="ui-field" />
              </div>
              <label className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700">
                <input ref={checkboxRef} type="checkbox" checked={consentAgreed} onChange={(event) => setConsentAgreed(event.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-brand" />
                Tôi đồng ý nhận mã xác thực qua SMS cho số điện thoại trên.
              </label>
              <button type="submit" className="ui-button w-full" disabled={isLoading || countdown > 0}>
                {isLoading && <Loader2 size={16} className="motion-safe:animate-spin" aria-hidden="true" />}
                {isLoading ? "Đang gửi mã…" : countdown > 0 ? "Thử lại sau " + countdown + " giây" : "Nhận mã xác thực OTP"}
              </button>
            </form>
          )}
          <Link href="/portal#ho-tro" className="inline-flex min-h-11 items-center text-sm font-medium text-brand hover:underline">Cần hỗ trợ truy cập?</Link>
        </div>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-5" aria-busy={isLoading}>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-brand-soft p-3 text-sm">
            <p><span className="text-slate-600">Mã gửi tới </span><strong>{maskedPhone || phoneNumber}</strong></p>
            <button type="button" className="inline-flex min-h-11 items-center gap-1.5 font-medium text-brand hover:underline" onClick={() => {
              setStep("phone");
              setCountdown(0);
              setErrorMessage(null);
            }}><RotateCcw size={15} aria-hidden="true" /> Đổi số</button>
          </div>
          {genericNotice && <p className="text-sm leading-relaxed text-slate-600" role="status">{genericNotice}</p>}
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Mã 6 chữ số</legend>
            <div className="grid grid-cols-6 gap-1.5 sm:gap-2">
              {otpDigits.map((digit, index) => (
                <input key={index} ref={(element) => { otpInputsRef.current[index] = element; }} type="text" inputMode="numeric"
                  maxLength={1} value={digit} aria-label={"Chữ số xác thực thứ " + (index + 1)}
                  onChange={(event) => handleOtpChange(index, event.target.value)} onKeyDown={(event) => handleOtpKeyDown(index, event)}
                  onPaste={handleOtpPaste} className="ui-field min-w-0 px-0 text-center font-mono text-lg" />
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
            <span>Chưa nhận được mã?</span>
            {countdown > 0
              ? <span>Gửi lại sau {countdown} giây</span>
              : <button type="button" onClick={() => handleSendOtp()} disabled={isLoading} className="min-h-11 font-medium text-brand hover:underline">Gửi lại mã</button>}
          </div>
          <button type="submit" className="ui-button-primary w-full" disabled={isLoading}>
            {isLoading && <Loader2 size={16} className="motion-safe:animate-spin" aria-hidden="true" />}
            {isLoading ? "Đang xác thực…" : "Xác nhận và vào sổ khám"}
          </button>
        </form>
      )}
    </AccessPage>
  );
}

export default function PatientLoginPage() {
  return <Suspense fallback={<AccessLoading />}><PatientLoginForm /></Suspense>;
}
