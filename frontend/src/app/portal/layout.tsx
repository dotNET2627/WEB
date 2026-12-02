import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cổng Bệnh Nhân - Sổ Khám Bệnh Nha Khoa Điện Tử | DentalCare",
  description: "Xem lịch hẹn, toa thuốc đã phát hành và gửi yêu cầu đặt lịch tại phòng khám nha khoa."
};

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
