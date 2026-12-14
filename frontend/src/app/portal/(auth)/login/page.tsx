import { PortalAuthPage } from "@/features/portal/PortalAuthPage";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Đăng nhập cổng bệnh nhân | Dental Care",
  description: "Đăng nhập sổ khám bằng mã bệnh nhân và ngày sinh, email hoặc Google."
};

export default function PatientLoginPage() {
  return <PortalAuthPage mode="login" />;
}
