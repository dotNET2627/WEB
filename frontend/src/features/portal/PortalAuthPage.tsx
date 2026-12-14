"use client";

import { Suspense, useState } from "react";
import { PatientRecordForm } from "./PatientRecordForm";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { PatientCredentialsForm } from "./PatientCredentialsForm";
import { AccessLoading, AccessPage } from "@/components/ui/access-page";
import { GooglePortalSignIn } from "@/features/portal/GooglePortalSignIn";
import { portalAuthPath, portalDestination, type PortalAuthMode } from "@/lib/portal-auth";

const errors: Record<string, string> = {
  unauthorized: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  account_not_registered: "Tài khoản này chưa đăng ký cổng bệnh nhân. Hãy chọn Đăng ký tài khoản.",
};

function PortalAuthOptions({ mode }: { mode: PortalAuthMode }) {
  const params = useSearchParams();
  const returnUrl = portalDestination(params.get("returnUrl"));
  const registering = mode === "register";
  const [byEmail, setByEmail] = useState(false);
  const errorCode = params.get("error") ?? "";
  const error = Object.hasOwn(errors, errorCode) ? errors[errorCode] : "";

  return (
    <AccessPage label="Cổng bệnh nhân"
      title={registering ? "Đăng ký tài khoản" : "Đăng nhập sổ khám"}
      description={registering
        ? "Tạo tài khoản bằng email hoặc tiếp tục với Google. Sau khi đăng ký, bạn tạo hồ sơ tại chi nhánh và có thể đặt lịch ngay."
        : byEmail ? "Dùng email và mật khẩu đã đăng ký." : "Dùng mã bệnh nhân trên phiếu khám và ngày sinh của bạn."}
      backLabel="Về cổng bệnh nhân">
      <div className="space-y-4">
        {error && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p>}
        {registering || byEmail
          ? <PatientCredentialsForm key={mode} mode={mode} returnUrl={returnUrl} />
          : <PatientRecordForm returnUrl={returnUrl} />}
        {!registering && <button type="button" className="ui-button w-full" onClick={() => setByEmail(!byEmail)}>
          {byEmail ? "Đăng nhập bằng mã bệnh nhân" : "Đăng nhập bằng email"}
        </button>}
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <span className="h-px flex-1 bg-slate-200" />
          <span>Hoặc tiếp tục với</span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>
        <div className="w-full max-w-[400px] space-y-3">
          <GooglePortalSignIn mode={mode} returnUrl={returnUrl} />
        </div>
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
