"use client";

import Link from "next/link";
import { OtpLinkForm, usePortalOtpEnabled } from "@/features/portal/OtpLinkForm";

export default function ConnectOtpPage() {
  const enabled = usePortalOtpEnabled();
  return (
    <section className="max-w-xl space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Liên kết số điện thoại</h1>
      {enabled ? (
        <>
          <p className="text-sm leading-relaxed text-slate-700">Mã SMS sẽ được gửi đến số điện thoại lưu tại phòng khám. Bạn có 10 phút sau khi dùng mã kích hoạt để hoàn tất liên kết.</p>
          <OtpLinkForm />
        </>
      ) : enabled === false
        ? <p className="text-sm text-slate-700">Liên kết OTP hiện chưa mở. Bạn có thể tiếp tục sử dụng hồ sơ.</p>
        : <p role="status" className="text-sm text-slate-700">Đang kiểm tra thiết lập OTP…</p>}
      <Link href="/portal/dashboard" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline underline-offset-4">
        Tiếp tục vào hồ sơ
      </Link>
    </section>
  );
}
