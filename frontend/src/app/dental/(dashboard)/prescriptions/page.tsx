import { Suspense } from "react";
import { MedicineCatalog } from "@/features/prescriptions/MedicineCatalog";
import { PrescriptionWorkspace } from "@/features/prescriptions/PrescriptionWorkspace";

export const metadata = { title: "Quản lý thuốc | Dental Care" };

export default async function PrescriptionsPage({ searchParams }: {
  searchParams: Promise<{ patientId?: string; appointmentId?: string; view?: string }>;
}) {
  const { patientId, appointmentId, view } = await searchParams;
  if (!patientId && !appointmentId && view !== "orders") return <MedicineCatalog />;

  return (
    <Suspense fallback={<p role="status">Đang tải đơn thuốc…</p>}>
      <PrescriptionWorkspace />
    </Suspense>
  );
}
