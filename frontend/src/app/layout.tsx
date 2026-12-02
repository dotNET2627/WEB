import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/contexts/AuthContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dental Care",
  description: "Cổng bệnh nhân và hệ thống quản lý phòng khám nha khoa"
};

export const viewport: Viewport = {
  themeColor: "#0E6B6B"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
