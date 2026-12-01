import { PortalAuthPage } from "@/features/portal/PortalAuthPage";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Đăng ký cổng bệnh nhân | Dental Care",
  description: "Tạo tài khoản sổ khám trực tuyến bằng email, Google hoặc Microsoft."
};

export default function PatientRegisterPage() {
  return <PortalAuthPage mode="register" />;
}
