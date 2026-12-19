"use client";

import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { OtpLinkForm, usePortalOtpEnabled } from "@/features/portal/OtpLinkForm";
import { portalCardPadded, portalSecondaryButton, portalSubtext, PortalPageHeader, PortalSectionHeading } from "@/components/portal/portal-ui";

export default function ConnectOtpPage() {
  const enabled = usePortalOtpEnabled();
  return (
    <div className="space-y-6">
      <PortalPageHeader eyebrow="Cổng bệnh nhân" title="Liên kết số điện thoại" description="Xác thực số điện thoại đã đăng ký tại phòng khám để bảo vệ tài khoản." />
      <section className={`${portalCardPadded} max-w-xl`}>
        <PortalSectionHeading icon={ShieldCheck} title="Xác thực OTP" />
        {enabled ? (
          <>
            <p className={`${portalSubtext} mt-3`}>Mã SMS sẽ được gửi đến số điện thoại lưu tại phòng khám. Bạn có 10 phút sau khi dùng mã kích hoạt để hoàn tất liên kết.</p>
            <div className="mt-5"><OtpLinkForm /></div>
          </>
        ) : enabled === false
          ? <p className="mt-3 text-sm text-slate-700">Liên kết OTP hiện chưa mở. Bạn có thể tiếp tục sử dụng hồ sơ.</p>
          : <p className="mt-3 text-sm text-slate-700" role="status">Đang kiểm tra thiết lập OTP…</p>}
        <Link href="/portal/dashboard" className={`${portalSecondaryButton} mt-5`}>Tiếp tục vào hồ sơ</Link>
      </section>
    </div>
  );
}
