"use client";

import { Records } from "@/features/portal/PortalRecords";
import { Pill } from "lucide-react";
import type { Prescription } from "@/features/portal/portal-types";
import { PrescriptionCard } from "@/features/portal/PrescriptionCard";

export default function PortalPrescriptionsPage() {
  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-800">Cổng bệnh nhân</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Toa thuốc của tôi</h1>
      </header>
      <Records<Prescription> title="Danh sách toa thuốc" icon={<Pill size={20} className="text-teal-700" aria-hidden="true" />}
        resource="prescriptions" empty="Bạn chưa có toa thuốc được phát hành tại phòng khám này." render={(items) => (
          <div className="mt-4 space-y-4">
            {[...items].sort((a, b) => +new Date(b.issuedAt ?? 0) - +new Date(a.issuedAt ?? 0)).map((order) => (
              <PrescriptionCard key={order.code} order={order} />
            ))}
          </div>
        )} />
    </div>
  );
}
