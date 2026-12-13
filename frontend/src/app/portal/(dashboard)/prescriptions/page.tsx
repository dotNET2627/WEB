"use client";

import type { ReactNode } from "react";
import { PatientShell } from "@/components/portal/patient-shell";
import { Records, usePortalData } from "@/features/portal/PortalRecords";
import { Pill } from "lucide-react";
import type { Prescription } from "@/features/portal/portal-types";

export default function PortalPrescriptionsPage() {
  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-teal-800">Cổng bệnh nhân</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Toa thuốc của tôi</h1>
      </header>
      <Records<Prescription> title="Danh sách toa thuốc" icon={<Pill size={20} className="text-teal-700" aria-hidden="true" />}
        resource="prescriptions" empty="Bạn chưa có toa thuốc được phát hành tại phòng khám này." render={(items) => (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="py-2 pr-4">Ngày phát hành</th>
                  <th className="py-2 pr-4">Trạng thái</th>
                  <th className="py-2 pr-4">Thuốc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((order) => (
                  <tr key={order.code} className="align-top">
                    <td className="py-3 pr-4 whitespace-nowrap text-slate-700">
                      {order.issuedAt ? new Date(order.issuedAt).toLocaleString("vi-VN") : "—"}
                    </td>
                    <td className="py-3 pr-4">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                        order.status === "Dispensed" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-700"
                      }`}>
                        {order.status === "Dispensed" ? "Đã cấp thuốc" : "Đã phát hành"}
                      </span>
                    </td>
                    <td className="py-3">
                      <ul className="space-y-1">
                        {order.medicines.map((item, index) => (
                          <li key={index}>
                            <p className="font-medium">{item.name} · {item.quantity} {item.unit}</p>
                            <p className="text-slate-600">{item.dosage}</p>
                            {item.instructions && <p className="text-slate-500 text-xs">{item.instructions}</p>}
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )} />
    </div>
  );
}

PortalPrescriptionsPage.getLayout = (page: ReactNode) => <PatientShell>{page}</PatientShell>;
