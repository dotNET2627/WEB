"use client";

import { Records } from "@/features/portal/PortalRecords";
import { Pill } from "lucide-react";
import type { Prescription } from "@/features/portal/portal-types";
import { PrescriptionCard } from "@/features/portal/PrescriptionCard";
import { PortalPageHeader } from "@/components/portal/portal-ui";

export default function PortalPrescriptionsPage() {
  return (
    <div className="space-y-6">
      <PortalPageHeader
        eyebrow="Cổng bệnh nhân"
        title="Toa thuốc của tôi"
        description="Các đơn thuốc bác sĩ đã phát hành và hướng dẫn sử dụng."
      />
      <Records<Prescription> title="Danh sách toa thuốc" icon={<Pill size={20} aria-hidden="true" />}
        resource="prescriptions" empty="Bạn chưa có toa thuốc được phát hành tại phòng khám này." render={(items) => (
          <div className="mt-4 space-y-3">
            {[...items].sort((a, b) => +new Date(b.issuedAt ?? 0) - +new Date(a.issuedAt ?? 0)).map((order) => (
              <PrescriptionCard key={order.code} order={order} />
            ))}
          </div>
        )} />
    </div>
  );
}
