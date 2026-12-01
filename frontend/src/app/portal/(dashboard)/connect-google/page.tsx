"use client";

import Link from "next/link";
import { GooglePortalSignIn, useGooglePortalEnabled } from "@/features/portal/GooglePortalSignIn";

export default function ConnectGooglePage() {
  const enabled = useGooglePortalEnabled();
  return (
    <section className="max-w-xl space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-8">
      <h1 className="text-2xl font-semibold tracking-tight">Liên kết tài khoản Google</h1>
      {enabled ? (
        <>
          <p className="text-sm leading-relaxed text-slate-700">Chọn tài khoản Google cá nhân để mở hồ sơ này trong các lần đăng nhập sau. Bạn có 10 phút sau khi dùng mã để hoàn tất liên kết.</p>
          <GooglePortalSignIn mode="link" />
        </>
      ) : enabled === false
        ? <p className="text-sm text-slate-700">Liên kết Google hiện chưa mở. Bạn có thể tiếp tục sử dụng hồ sơ.</p>
        : <p className="text-sm text-slate-700" role="status">Đang kiểm tra thiết lập Google…</p>}
      <Link href="/portal/dashboard" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline underline-offset-4">
        Tiếp tục vào hồ sơ
      </Link>
    </section>
  );
}
