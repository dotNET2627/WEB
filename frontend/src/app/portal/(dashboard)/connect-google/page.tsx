"use client";

import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { GooglePortalSignIn, useGooglePortalEnabled } from "@/features/portal/GooglePortalSignIn";
import { portalCardPadded, portalSecondaryButton, portalSubtext, PortalPageHeader, PortalSectionHeading } from "@/components/portal/portal-ui";

export default function ConnectGooglePage() {
  const enabled = useGooglePortalEnabled();
  return (
    <div className="space-y-6">
      <PortalPageHeader eyebrow="Cổng bệnh nhân" title="Liên kết tài khoản Google" description="Dùng tài khoản Google cá nhân để đăng nhập nhanh vào sổ khám ở các lần sau." />
      <section className={`${portalCardPadded} max-w-xl`}>
        <PortalSectionHeading icon={ShieldCheck} title="Xác thực Google" />
        {enabled ? (
          <>
            <p className={`${portalSubtext} mt-3`}>Chọn tài khoản Google cá nhân để mở hồ sơ này trong các lần đăng nhập sau. Bạn có 10 phút sau khi dùng mã để hoàn tất liên kết.</p>
            <div className="mt-5"><GooglePortalSignIn mode="link" /></div>
          </>
        ) : enabled === false
          ? <p className="mt-3 text-sm text-slate-700">Liên kết Google hiện chưa mở. Bạn có thể tiếp tục sử dụng hồ sơ.</p>
          : <p className="mt-3 text-sm text-slate-700" role="status">Đang kiểm tra thiết lập Google…</p>}
        <Link href="/portal/dashboard" className={`${portalSecondaryButton} mt-5`}>Tiếp tục vào hồ sơ</Link>
      </section>
    </div>
  );
}
