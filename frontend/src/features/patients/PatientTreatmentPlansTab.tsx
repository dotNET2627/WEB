"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { CreateTreatmentPlanDrawer } from "@/components/treatments/create-treatment-plan-drawer";
import { TreatmentStepsManager } from "@/components/treatments/treatment-steps-manager";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DataTable, type Column } from "@/components/ui/data-table";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/useAuth";
import { doctorService } from "@/services/doctor-service";
import { treatmentPlanService } from "@/services/treatment-plan-service";
import type { Doctor } from "@/types/doctor";
import type { PatientDetail } from "@/types/patient";
import type { TreatmentPlan } from "@/types/treatment-plan";

const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh"
});
type SortField = "createdAt" | "updatedAt";
type Panel = { type: "edit"; plan?: TreatmentPlan } | { type: "steps" | "delete"; plan: TreatmentPlan };

export function PatientTreatmentPlansTab({ patient }: { patient: PatientDetail }) {
  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();
  const clinicId = user?.activeClinicId;
  const canEdit = hasPermission("patients.update");
  const canListDoctors = canEdit && hasPermission("doctors.read");
  const [plans, setPlans] = useState<TreatmentPlan[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [doctorError, setDoctorError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [sort, setSort] = useState<{ field: SortField; direction: "asc" | "desc" }>({ field: "createdAt", direction: "desc" });

  function reload() {
    setError("");
    setLoading(true);
    setRevision(value => value + 1);
  }

  useEffect(() => {
    let current = true;
    treatmentPlanService.getByPatientId(patient.id)
      .then(rows => { if (current) setPlans(rows); })
      .catch(err => { if (current) setError(err instanceof Error ? err.message : "Không tải được kế hoạch điều trị."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [patient.id, revision]);

  useEffect(() => {
    if (!canListDoctors || !clinicId) return;
    let current = true;
    async function loadDoctors(id: string) {
      const list: Doctor[] = [];
      for (let page = 1; current; page++) {
        const result = await doctorService.getDoctors({ clinicId: id, page, pageSize: 100 });
        list.push(...result.items);
        if (!result.items.length || list.length >= result.totalCount) break;
      }
      if (current) setDoctors(list);
    }
    loadDoctors(clinicId).catch(() => { if (current) setDoctorError(true); });
    return () => { current = false; };
  }, [clinicId, canListDoctors]);

  async function deletePlan() {
    if (panel?.type !== "delete" || deleting) return;
    setDeleting(true);
    try {
      await treatmentPlanService.remove(patient.id, panel.plan.id);
      setPlans(current => current.filter(plan => plan.id !== panel.plan.id));
      setPanel(null);
      showToast("Đã xóa kế hoạch điều trị.", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Không thể xóa kế hoạch.", "error");
    } finally {
      setDeleting(false);
    }
  }

  const sorted = [...plans].sort((a, b) =>
    (Date.parse(a[sort.field]) - Date.parse(b[sort.field])) * (sort.direction === "asc" ? 1 : -1));
  const columns: Column<TreatmentPlan>[] = [
    {
      key: "name", header: "Kế hoạch điều trị",
      render: plan => (
        <div className="flex flex-wrap items-center gap-2 py-2">
          {canEdit && plan.status !== "Cancelled" ? (
            <button type="button" className="cursor-pointer text-left font-medium text-slate-900 hover:text-teal-700 hover:underline"
              title="Xem các giai đoạn điều trị" onClick={() => setPanel({ type: "steps", plan })}>
              {plan.name}
            </button>
          ) : <span>{plan.name}</span>}
          {plan.status === "Cancelled" && <span className="rounded bg-red-50 px-2 py-0.5 text-xs text-red-700">Đã hủy</span>}
        </div>
      )
    },
    {
      key: "doctorName", header: "Y bác sĩ điều trị",
      render: plan => plan.doctorName
        ? <span className="inline-block rounded-md bg-sky-50 px-2 py-1 text-xs font-medium text-sky-800 ring-1 ring-inset ring-sky-200">{plan.doctorName}</span>
        : <span className="text-sm text-slate-500">{plan.doctorId ? "Không còn tại chi nhánh" : "Chưa chỉ định"}</span>
    },
    { key: "assistantName", header: "Phụ tá", render: plan => plan.assistantName || "—" },
    { key: "createdAt", header: "Ngày tạo", sortable: true, align: "center",
      render: plan => dateFormat.format(new Date(plan.createdAt)) },
    { key: "updatedAt", header: "Cập nhật lần cuối", sortable: true, align: "center",
      render: plan => dateFormat.format(new Date(plan.updatedAt)) }
  ];

  if (canEdit) columns.push({
    key: "actions", header: "Thao tác", align: "right", width: "120px",
    render: plan => (
      <div className="flex justify-end gap-2">
        {plan.status !== "Cancelled" && (
          <button type="button" title="Sửa kế hoạch" aria-label={`Sửa kế hoạch ${plan.name}`}
            className="grid size-8 cursor-pointer place-items-center rounded-lg bg-teal-800 text-white hover:bg-teal-900"
            onClick={() => setPanel({ type: "edit", plan })}>
            <Pencil className="size-4" />
          </button>
        )}
        <button type="button" title="Xóa kế hoạch" aria-label={`Xóa kế hoạch ${plan.name}`}
          className="grid size-8 cursor-pointer place-items-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50"
          onClick={() => setPanel({ type: "delete", plan })}>
          <Trash2 className="size-4" />
        </button>
      </div>
    )
  });

  return (
    <section aria-label="Kế hoạch điều trị" className="min-w-0 space-y-4">
      {canEdit && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {doctorError && <span role="alert" className="mr-auto text-sm text-amber-800">Không tải được danh sách bác sĩ.</span>}
          <button type="button" className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900"
            onClick={() => setPanel({ type: "edit" })}>
            <Plus className="size-4" /> Thêm kế hoạch điều trị
          </button>
        </div>
      )}
      <DataTable columns={columns} data={sorted} keyExtractor={plan => plan.id} minWidth="860px"
        isLoading={loading} error={error} onRetry={reload} emptyTitle="Chưa có kế hoạch điều trị"
        emptyDescription="Bệnh nhân này chưa có kế hoạch điều trị tại chi nhánh đang chọn."
        sortColumn={sort.field} sortDirection={sort.direction} onSort={field => {
          if (field === "createdAt" || field === "updatedAt") {
            setSort({ field, direction: sort.field === field && sort.direction === "desc" ? "asc" : "desc" });
          }
        }} />
      {canEdit && panel?.type === "edit" && (
        <CreateTreatmentPlanDrawer isOpen patientView patientId={patient.id} patientName={patient.fullName}
          plan={panel.plan} doctors={doctors} defaultDoctorId={doctors.find(d => d.id === patient.primaryDoctorId)?.id}
          onClose={() => setPanel(null)} onSuccess={reload} />
      )}
      {canEdit && panel?.type === "steps" && (
        <TreatmentStepsManager plan={panel.plan} doctors={doctors} onClose={() => { setPanel(null); reload(); }} />
      )}
      {canEdit && panel?.type === "delete" && (
        <ConfirmDialog isOpen title="Xóa vĩnh viễn kế hoạch điều trị?"
          description={`Kế hoạch “${panel.plan.name}”${panel.plan.status === "Cancelled" ? " (đã hủy)" : ""} của ${patient.fullName} và các bước điều trị thuộc kế hoạch sẽ bị xóa. Hóa đơn, phiếu thu và lịch nhắc tái khám vẫn được giữ. Thao tác này không thể hoàn tác.`}
          confirmLabel="Xác nhận xóa" cancelLabel="Giữ lại" isLoading={deleting}
          onConfirm={deletePlan} onClose={() => { if (!deleting) setPanel(null); }} />
      )}
    </section>
  );
}
