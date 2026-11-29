import { Suspense } from "react";
import { PrescriptionWorkspace } from "@/features/prescriptions/PrescriptionWorkspace";

export default function PrescriptionsPage() {
  return (
    <Suspense fallback={<p role="status">Đang tải đơn thuốc…</p>}>
      <PrescriptionWorkspace />
    </Suspense>
  );
}
