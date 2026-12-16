import Link from "next/link";
import type { Metadata } from "next";
import { AccessPage } from "@/components/ui/access-page";
import { PortalCodeForm } from "@/features/portal/PortalCodeForm";
import { portalAuthPath, portalDestination } from "@/lib/portal-auth";

export const metadata: Metadata = {
  title: "Kích hoạt cổng bệnh nhân | Dental Care",
  description: "Nhập mã một lần do phòng khám cấp để mở sổ khám trực tuyến."
};

export default async function ActivatePage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const returnUrl = portalDestination((await searchParams).returnUrl);

  return (
    <AccessPage label="Cổng bệnh nhân" title="Kích hoạt cổng bệnh nhân"
      description="Nhập mã do phòng khám cấp. Mỗi mã có hiệu lực 15 phút và dùng được một lần."
      backHref={portalAuthPath("login", returnUrl)} backLabel="Đăng nhập sổ khám">
      <PortalCodeForm returnUrl={returnUrl} />
      <Link href="/portal#ho-tro" className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-brand hover:underline">Cần mã mới?</Link>
    </AccessPage>
  );
}
