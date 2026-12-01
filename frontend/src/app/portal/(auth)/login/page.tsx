import { PortalAuthPage } from "@/features/portal/PortalAuthPage";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Đăng nhập cổng bệnh nhân | Dental Care",
  description: "Đăng nhập sổ khám trực tuyến bằng email, Google hoặc Microsoft."
};

export default function PatientLoginPage() {
  return <PortalAuthPage mode="login" />;
}
