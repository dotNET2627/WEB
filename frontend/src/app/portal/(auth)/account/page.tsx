import Link from "next/link";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AccessPage } from "@/components/ui/access-page";
import { PortalCodeForm } from "@/features/portal/PortalCodeForm";
import { PORTAL_COOKIE, portalAccountPath, portalAuthPath, portalDestination } from "@/lib/portal-auth";
import { portalBackend } from "@/lib/portal-server";

export const metadata: Metadata = {
  title: "Liên kết hồ sơ bệnh nhân | Dental Care",
  robots: { index: false, follow: false }
};

export default async function PatientAccountPage({ searchParams }: PageProps<"/portal/account">) {
  const returnUrl = portalDestination((await searchParams).returnUrl);
  const login = portalAuthPath("login", returnUrl);
  const token = (await cookies()).get(PORTAL_COOKIE)?.value;
  if (!token) redirect(login);

  const upstream = await portalBackend("auth/account", { headers: { Authorization: "Portal " + token } }).catch(() => null);
  if (upstream?.status === 401) redirect(login);
  const account = upstream?.ok ? await upstream.json().catch(() => null) : null;
  if (account?.hasLinkedRecord === true) redirect(returnUrl);

  return (
    <AccessPage label="Cổng bệnh nhân" title="Liên kết hồ sơ bệnh nhân"
      description="Dùng mã một lần do phòng khám cấp để mở lịch hẹn và toa thuốc trong sổ khám của bạn."
      backLabel="Về cổng bệnh nhân">
      {account?.hasLinkedRecord === false ? (
        <PortalCodeForm linkAccount returnUrl={returnUrl} />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-rose-800" role="alert">Chưa thể kiểm tra tài khoản. Vui lòng thử lại.</p>
          <a className="ui-button" href={portalAccountPath(returnUrl)}>Thử lại</a>
        </div>
      )}
      <Link href="/portal#ho-tro" className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-brand hover:underline">
        Tôi cần mã từ phòng khám
      </Link>
    </AccessPage>
  );
}
