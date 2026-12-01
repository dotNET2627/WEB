"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PatientCredentialsForm } from "./PatientCredentialsForm";
import { ProviderIcon } from "./ProviderIcon";
import { AccessLoading, AccessPage } from "@/components/ui/access-page";
import { GooglePortalSignIn, usePortalProviderEnabled } from "@/features/portal/GooglePortalSignIn";
import { portalAuthPath, portalDestination, type PortalAuthMode } from "@/lib/portal-auth";

const errors: Record<string, string> = {
  unauthorized: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  account_not_registered: "Tài khoản này chưa đăng ký cổng bệnh nhân. Hãy chọn Đăng ký tài khoản.",
  microsoft_failed: "Chưa hoàn tất xác thực Microsoft. Vui lòng thử lại.",
  microsoft_unavailable: "Chưa kết nối được Microsoft. Bạn có thể chọn phương thức khác hoặc thử lại sau.",
};

function PortalAuthOptions({ mode }: { mode: PortalAuthMode }) {
  const params = useSearchParams();
  const returnUrl = portalDestination(params.get("returnUrl"));
  const google = usePortalProviderEnabled("google");
  const microsoft = usePortalProviderEnabled("microsoft");
  const registering = mode === "register";
  const label = registering ? "Đăng ký" : "Đăng nhập";
  const unavailable = [
    ...(google === false ? ["Google"] : []),
    ...(microsoft === false ? ["Microsoft"] : []),
  ];
  const providerNote = unavailable.length
    ? unavailable.join(" và ") + " tạm thời chưa dùng được. Bạn vẫn có thể " +
      (registering ? "đăng ký" : "đăng nhập") + " bằng email và mật khẩu ở trên."
    : "";
  const errorCode = params.get("error") ?? "";
  const error = Object.hasOwn(errors, errorCode) ? errors[errorCode] : "";

  return (
    <AccessPage label="Cổng bệnh nhân"
      title={registering ? "Đăng ký tài khoản" : "Đăng nhập sổ khám"}
      description={registering
        ? "Tạo tài khoản bằng email hoặc tiếp tục với Google, Microsoft. Sau khi đăng ký, liên kết hồ sơ bằng mã do phòng khám cấp."
        : "Chọn phương thức bạn đã dùng để đăng ký cổng bệnh nhân."}
      backLabel="Về cổng bệnh nhân">
      <div className="space-y-4">
        {error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
        <PatientCredentialsForm key={mode} mode={mode} returnUrl={returnUrl} />
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <span className="h-px flex-1 bg-slate-200" />
          <span>Hoặc tiếp tục với</span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>
        <div className="space-y-3">
          {google === true ? <GooglePortalSignIn mode={mode} returnUrl={returnUrl} /> : (
            <button type="button" className="ui-button w-full" disabled
              aria-busy={google === undefined || undefined}
              aria-describedby={providerNote ? "portal-provider-note" : undefined}>
              <ProviderIcon provider="google" />{label} bằng Google
            </button>
          )}
          {microsoft === true ? (
            <form action="/api/portal/microsoft" method="post">
              <input type="hidden" name="mode" value={mode} />
              <input type="hidden" name="returnUrl" value={returnUrl} />
              <button type="submit" className="ui-button w-full">
                <ProviderIcon provider="microsoft" />{label} bằng Microsoft
              </button>
            </form>
          ) : (
            <button type="button" className="ui-button w-full" disabled
              aria-busy={microsoft === undefined || undefined}
              aria-describedby={providerNote ? "portal-provider-note" : undefined}>
              <ProviderIcon provider="microsoft" />{label} bằng Microsoft
            </button>
          )}
        </div>
        {providerNote && <p id="portal-provider-note" className="text-sm leading-relaxed text-slate-600">{providerNote}</p>}
        <div className="space-y-2 border-t border-slate-200 pt-3 text-sm">
          <p className="text-slate-700">
            {registering ? "Đã có tài khoản? " : "Lần đầu sử dụng? "}
            <Link href={portalAuthPath(registering ? "login" : "register", returnUrl)} className="inline-flex min-h-11 items-center font-medium text-brand underline underline-offset-4">
              {registering ? "Đăng nhập" : "Đăng ký tài khoản"}
            </Link>
          </p>
          {!registering && (
            <Link href={returnUrl === "/portal/booking" ? "/portal/activate?returnUrl=%2Fportal%2Fbooking" : "/portal/activate"}
              className="inline-flex min-h-11 items-center font-medium text-brand hover:underline">
              Dùng mã phòng khám cấp
            </Link>
          )}
          <Link href="/portal#ho-tro" className="flex min-h-11 items-center font-medium text-brand hover:underline">Cần hỗ trợ truy cập?</Link>
        </div>
      </div>
    </AccessPage>
  );
}

export function PortalAuthPage({ mode }: { mode: PortalAuthMode }) {
  return <Suspense fallback={<AccessLoading />}><PortalAuthOptions mode={mode} /></Suspense>;
}
