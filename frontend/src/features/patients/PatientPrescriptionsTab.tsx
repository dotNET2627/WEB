"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { patientService } from "@/services/patient-service";
import { prescriptionService, type Prescription, type PrescriptionAction } from "@/services/prescription-service";
import { PrescriptionForm } from "@/features/prescriptions/PrescriptionForm";
import { actions, PrescriptionDetail } from "@/features/prescriptions/PrescriptionWorkspace";
import type { PatientDetail, TreatmentProgressEntry } from "@/types/patient";

const date = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });

export function PatientPrescriptionsTab({ patient }: { patient: PatientDetail }) {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<Awaited<ReturnType<typeof prescriptionService.list>>>();
  const [progress, setProgress] = useState<TreatmentProgressEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState<"new" | Prescription | null>(null);
  const [selected, setSelected] = useState<Prescription | null>(null);
  const [action, setAction] = useState<PrescriptionAction>();
  const [busy, setBusy] = useState(false);

  function reload(nextPage = page) {
    setLoading(true);
    setError("");
    setSelected(null);
    setPage(nextPage);
    setRevision(value => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      prescriptionService.list(patient.id, page, controller.signal),
      patientService.getTreatmentProgress(patient.id),
    ]).then(([orders, entries]) => {
      if (controller.signal.aborted) return;
      setData(orders);
      setProgress(entries);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Không tải được đơn thuốc.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [patient.id, page, revision]);

  async function confirm() {
    if (!selected || !action || busy) return;
    setBusy(true);
    try {
      await prescriptionService.action(patient.id, selected.id, action);
      showToast("Đã cập nhật đơn thuốc.", "success");
      reload();
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : "Không cập nhật được đơn thuốc.", "error");
    } finally {
      setAction(undefined);
      setBusy(false);
    }
  }

  const columns: Column<Prescription>[] = [
    { key: "treatmentProgressId", header: "Quá trình điều trị", width: "25%", render: row => {
      if (!row.treatmentProgressId) return "—";
      const visit = progress.find(entry => entry.id === row.treatmentProgressId);
      if (!visit) return "Lần điều trị đã xóa";
      return <div className="py-2">
        <span>{visit.date.split("-").reverse().join("/")}</span>
        <p className="line-clamp-2 break-words text-xs text-slate-600" title={visit.currentTreatment}>{visit.currentTreatment}</p>
      </div>;
    } },
    { key: "doctorName", header: "Y bác sĩ kê đơn", width: "22%", render: row =>
      row.doctorName || row.requestedDoctorName || (row.status === "Draft" ? "Chờ bác sĩ duyệt" : "—") },
    { key: "diagnosis", header: "Chẩn đoán", render: row =>
      <button type="button" className="cursor-pointer py-3 text-left font-medium text-teal-800 hover:underline"
        onClick={event => { event.stopPropagation(); setSelected(row); }}>
        {row.diagnosis}
        {row.status === "Cancelled" && <span className="ml-2 text-xs text-red-700">Đã hủy</span>}
      </button> },
    { key: "createdAt", header: "Ngày lập đơn", width: "18%", align: "center", render: row =>
      <time dateTime={row.header?.date ?? row.createdAt}>{row.header?.date.split("-").reverse().join("/") ?? date.format(new Date(row.createdAt))}</time> },
  ];

  return (
    <section aria-label="Đơn thuốc" className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <button className="inline-flex items-center gap-2 rounded-lg bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-60"
          type="button" onClick={() => setForm("new")}>
          <Plus className="size-4" /> Tạo đơn thuốc
        </button>
      </div>
      <DataTable columns={columns} data={data?.items ?? []} keyExtractor={row => row.id}
        isLoading={loading} error={error} onRetry={() => reload()} minWidth="720px"
        page={page} pageSize={10} totalCount={data?.totalCount ?? 0} onPageChange={reload}
        emptyTitle="Chưa có đơn thuốc" emptyDescription="Đơn thuốc của bệnh nhân tại chi nhánh này sẽ hiển thị ở đây."
        onRowClick={setSelected} />
      {form && (
          <PrescriptionForm patientId={patient.id} patientName={patient.fullName} appointmentId={null} progress={progress}
            draft={form === "new" ? undefined : form} onClose={() => setForm(null)}
            onSaved={() => {
              setForm(null);
              reload(form === "new" ? 1 : page);
              showToast("Đã lưu đơn nháp.", "success");
            }} />
      )}
      {selected && !action && (
        <Drawer isOpen width="wide" title="Đơn thuốc" onClose={() => setSelected(null)}>
          <PrescriptionDetail prescription={selected} patientName={patient.fullName} patientCode={patient.patientCode ?? ""}
            canEdit={selected.ownsPrescription && (selected.status === "Draft" || selected.status === "Issued")}
            onEdit={() => { setForm(selected); setSelected(null); }} onAction={setAction} hasPermission={hasPermission} />
        </Drawer>
      )}
      {action && <ConfirmDialog isOpen title={actions[action].label} description={actions[action].description}
        confirmLabel={actions[action].label} isDestructive={action === "cancel"} isLoading={busy}
        onClose={() => setAction(undefined)} onConfirm={confirm} />}
    </section>
  );
}
