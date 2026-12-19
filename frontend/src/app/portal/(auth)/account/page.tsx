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
  const params = await searchParams;
  const returnUrl = portalDestination(params.returnUrl);
  const addProfile = params.addProfile === "1";
  const login = portalAuthPath("login", returnUrl);
  const token = (await cookies()).get(PORTAL_COOKIE)?.value;
  if (!token) redirect(login);

  const upstream = await portalBackend("auth/account", { headers: { Authorization: "Portal " + token } }).catch(() => null);
  if (upstream?.status === 401) redirect(login);
  const account = upstream?.ok ? await upstream.json().catch(() => null) : null;
  if (account?.hasLinkedRecord === true && !addProfile) redirect(returnUrl);

  if (account?.locked === true) {
    return (
      <AccessPage label="Cổng bệnh nhân" title="Tài khoản đã bị khóa"
        description="Tài khoản bệnh nhân đã bị khóa. Vui lòng liên hệ phòng khám để mở khóa."
        backLabel="Về cổng bệnh nhân">
        <p role="alert" className="text-sm text-rose-800">
          Tài khoản bệnh nhân đã bị khóa. Vui lòng liên hệ phòng khám để mở khóa.
        </p>
      </AccessPage>
    );
  }

  return (
    <AccessPage label="Cổng bệnh nhân" title="Liên kết hồ sơ bệnh nhân"
      description="Nhận mã qua email hoặc nhập mã từ phòng khám để xem lịch hẹn và toa thuốc."
      backLabel="Về cổng bệnh nhân">
      {account && (account.hasLinkedRecord === false || addProfile) ? (
        <PortalCodeForm linkAccount returnUrl={returnUrl} />
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-rose-800" role="alert">Chưa thể kiểm tra tài khoản. Vui lòng thử lại.</p>
          <a className="ui-button" href={portalAccountPath(returnUrl)}>Thử lại</a>
        </div>
      )}
    </AccessPage>
  );
}
