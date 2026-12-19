"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { treatmentPlanService } from "@/services/treatment-plan-service";
import { doctorService } from "@/services/doctor-service";
import { patientService } from "@/services/patient-service";
import type { TreatmentPlan, TreatmentPlanStatus } from "@/types/treatment-plan";
import { useToast } from "@/components/ui/toast";
import type { PatientListItem } from "@/types/patient";
import type { Doctor } from "@/types/doctor";
import { DataTable, type Column } from "@/components/ui/data-table";
import { StatusTag } from "@/components/ui/status-tag";
import { CreateTreatmentPlanDrawer } from "@/components/treatments/create-treatment-plan-drawer";
import { TreatmentStepsManager } from "@/components/treatments/treatment-steps-manager";
import { SignaturePadModal } from "@/components/treatments/signature-pad-modal";
import { env } from "@/lib/env";
import { getAccessToken } from "@/lib/api-client";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Plus, ClipboardList, User, Layers, PenTool, FileDown } from "lucide-react";

export function TreatmentPlansView() {
  const { user } = useAuth();
  const clinicId = user?.activeClinicId;

  if (!clinicId) {
    return <p className="text-sm text-slate-600">Chọn phòng khám ở thanh điều hướng để xem phác đồ điều trị.</p>;
  }

  return <ClinicTreatmentPlansView key={clinicId} />;
}

function ClinicTreatmentPlansView() {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();
  const canEdit = hasPermission("patients.update");
  const canManageFinance = hasPermission("invoices.read") || hasPermission("invoices.pay");
  const [patients, setPatients] = useState<PatientListItem[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string>("");
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [plans, setPlans] = useState<TreatmentPlan[]>([]);
  const [loading, setLoading] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<TreatmentPlan>();
  const [changingStatus, setChangingStatus] = useState<string | null>(null);
  const [activePlanForSteps, setActivePlanForSteps] = useState<TreatmentPlan | null>(null);
  const [activePlanForSign, setActivePlanForSign] = useState<TreatmentPlan | null>(null);
  const [exportingPlanId, setExportingPlanId] = useState<string | null>(null);

  // Load danh sách bệnh nhân và bác sĩ ban đầu
  useEffect(() => {
    async function loadInitData() {
      try {
        const [patientsRes, doctorsRes] = await Promise.all([
          patientService.getPage(1, 50),
          doctorService.getDoctors({ pageSize: 50 })
        ]);
        if (patientsRes?.items && patientsRes.items.length > 0) {
          setPatients(patientsRes.items);
          setSelectedPatientId(patientsRes.items[0].id);
        }
        if (doctorsRes?.items) {
          setDoctors(doctorsRes.items);
        }
      } catch (err) {
        console.error("Lỗi tải danh sách ban đầu:", err);
      }
    }
    loadInitData();
  }, []);

  // Load danh sách phác đồ khi chọn bệnh nhân
  const loadPlans = useCallback(async () => {
    if (!selectedPatientId) return;
    setLoading(true);
    try {
      const data = await treatmentPlanService.getByPatientId(selectedPatientId);
      setPlans(data || []);
    } catch (err) {
      console.error("Lỗi tải phác đồ điều trị:", err);
      setPlans([]);
    } finally {
      setLoading(false);
    }
  }, [selectedPatientId]);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const selectedPatient = patients.find((p) => p.id === selectedPatientId);

  async function changeStatus(plan: TreatmentPlan, status: TreatmentPlanStatus) {
    setChangingStatus(plan.id);
    try {
      const updated = await treatmentPlanService.changeStatus(plan.patientId, plan.id, status);
      setPlans((current) => current.map((item) => item.id === updated.id ? updated : item));
      showToast("Đã cập nhật trạng thái phác đồ.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Không thể cập nhật trạng thái.", "error");
    } finally {
      setChangingStatus(null);
    }
  }

  const getDoctorName = (doctorId?: string | null) => {
    if (!doctorId) return "Chưa chỉ định";
    const doc = doctors.find((d) => d.id === doctorId);
    return doc ? (doc.doctorName || doc.email || "Bác sĩ") : doctorId;
  };

  const getStatusVariant = (status: string) => {
    switch (status) {
      case "InProgress":
        return { label: "Đang điều trị", variant: "info" as const };
      case "Completed":
        return { label: "Hoàn thành", variant: "success" as const };
      case "Paused":
        return { label: "Tạm dừng", variant: "warning" as const };
      case "Cancelled":
        return { label: "Đã hủy", variant: "danger" as const };
      default:
        return { label: status, variant: "neutral" as const };
    }
  };

  const columns: Column<TreatmentPlan>[] = [
    {
      key: "name",
      header: "Tên phác đồ điều trị",
      sortable: true,
      render: (row) => (
        <div>
          <div className="font-medium text-slate-900">{row.name}</div>
          {row.notes && <div className="text-xs text-slate-500 line-clamp-1 mt-0.5">{row.notes}</div>}
        </div>
      )
    },
    {
      key: "doctorId",
      header: "Bác sĩ phụ trách",
      render: (row) => (
        <div className="flex items-center gap-1.5 text-xs text-slate-700">
          <User className="h-3.5 w-3.5 text-slate-400" />
          <span>{getDoctorName(row.doctorId)}</span>
        </div>
      )
    },
    ...(canManageFinance ? [{
      key: "estimatedCost",
      header: "Chi phí dự kiến",
      sortable: true,
      render: (row: TreatmentPlan) => (
        <span className="font-semibold text-slate-800">
          {row.estimatedCost.toLocaleString("vi-VN")} đ
        </span>
      )
    }] : []),
    {
      key: "startDate",
      header: "Thời gian dự kiến",
      render: (row) => (
        <div className="text-xs text-slate-600">
          <div>Từ: {new Date(row.startDate).toLocaleDateString("vi-VN")}</div>
          {row.endDate && <div>Đến: {new Date(row.endDate).toLocaleDateString("vi-VN")}</div>}
        </div>
      )
    },
    {
      key: "status",
      header: "Trạng thái",
      render: (row) => {
        const { label, variant } = getStatusVariant(row.status);
        if (canEdit) {
          return (
            <select
              aria-label={`Trạng thái phác đồ ${row.name}`}
              className="rounded border border-[var(--border)] px-2 py-1 text-sm"
              value={row.status}
              disabled={changingStatus !== null}
              onChange={(event) => void changeStatus(row, event.target.value as TreatmentPlanStatus)}
            >
              {(["InProgress", "Completed", "Paused", "Cancelled"] as const).map((status) => (
                <option key={status} value={status}>{getStatusVariant(status).label}</option>
              ))}
            </select>
          );
        }
        return <StatusTag variant={variant}>{label}</StatusTag>;
      }
    },
    {
      key: "actions",
      header: "Giai đoạn & Tiến trình",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <button
              type="button"
              className="text-sm font-medium text-blue-700 hover:underline"
              onClick={() => { setEditingPlan(row); setIsDrawerOpen(true); }}
            >
              Sửa phác đồ
            </button>
          )}
          {canEdit && (
            <button
              onClick={() => setActivePlanForSign(row)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/80 px-2.5 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-100 transition shadow-2xs"
              title="Ký cam kết phác đồ"
            >
              <PenTool className="h-3.5 w-3.5 text-teal-600" />
              Ký cam kết
            </button>
          )}
          <button
            onClick={async () => {
              if (!selectedPatientId) return;
              setExportingPlanId(row.id);
              try {
                const baseUrl = env.apiBaseUrl;
                const token = getAccessToken();
                const res = await fetch(
                  `${baseUrl}${treatmentPlanService.exportPdfUrl(selectedPatientId, row.id)}`,
                  {
                    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
                  }
                );
                if (!res.ok) throw new Error("Không thể xuất PDF");
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                window.open(url, "_blank", "noopener,noreferrer");
              } catch (err) {
                console.error("Lỗi xuất PDF:", err);
                alert("Không thể xuất file PDF. Vui lòng thử lại.");
              } finally {
                setExportingPlanId(null);
              }
            }}
            disabled={exportingPlanId === row.id}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition shadow-2xs"
            title="Xuất bản in PDF"
          >
            <FileDown className="h-3.5 w-3.5 text-slate-600" />
            {exportingPlanId === row.id ? "Đang xuất..." : "Xuất PDF"}
          </button>
          <button
            onClick={() => setActivePlanForSteps(row)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 hover:text-blue-800 transition shadow-2xs"
          >
            <Layers className="h-3.5 w-3.5 text-blue-600" />
            Xem Giai Đoạn (Kanban/Timeline)
          </button>
        </div>
      )
    }
  ];

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="flex flex-col gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:flex-row sm:items-center sm:justify-between shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ClipboardList className="h-6 w-6 text-blue-600" />
            Quản Lý Phác Đồ Điều Trị Dài Hạn
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Lập kế hoạch phác đồ, theo dõi chi phí dự kiến và tiến độ điều trị theo từng hồ sơ bệnh nhân.
          </p>
        </div>

        {canEdit && <button
          onClick={() => { setEditingPlan(undefined); setIsDrawerOpen(true); }}
          disabled={!selectedPatientId}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-brand-hover disabled:opacity-50 transition"
        >
          <Plus className="h-4 w-4" />
          Tạo Phác Đồ Mới
        </button>}
      </div>

      {/* Patient Selector Filter with Search */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xs">
        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
          Chọn Hồ Sơ Bệnh Nhân:
        </label>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchableSelect<PatientListItem>
            value={selectedPatientId}
            onChange={setSelectedPatientId}
            placeholder="Tìm kiếm bệnh nhân (tên, mã, SĐT)..."
            className="w-full sm:max-w-md"
            minSearchLength={1}
            debounceMs={300}
            maxResults={20}
            initialOptions={patients.map((p) => ({
              value: p.id,
              label: `${p.patientCode ? `[${p.patientCode}] ` : ""}${p.fullName} ${p.phoneNumber ? `(${p.phoneNumber})` : ""}`,
              data: p,
            }))}
            searchFn={async (query) => {
              const res = await patientService.getPatients({ page: 1, pageSize: 20, search: query });
              return res.items.map((p) => ({
                value: p.id,
                label: `${p.patientCode ? `[${p.patientCode}] ` : ""}${p.fullName} ${p.phoneNumber ? `(${p.phoneNumber})` : ""}`,
                data: p,
              }));
            }}
            getOptionLabel={(opt) => opt.label}
            getOptionKey={(opt) => opt.value}
          />

          {selectedPatient && (
            <div className="text-xs text-slate-500 flex items-center gap-3">
              <span>Mã BN: <strong className="text-slate-800">{selectedPatient.patientCode || "N/A"}</strong></span>
              <span>SĐT: <strong className="text-slate-800">{selectedPatient.phoneNumber || "Chưa có"}</strong></span>
            </div>
          )}
        </div>
      </div>

      {/* Main Table */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
        <DataTable
          columns={columns}
          data={plans}
          isLoading={loading}
          keyExtractor={(row) => row.id}
          emptyTitle="Chưa có phác đồ điều trị"
          emptyDescription="Bệnh nhân này chưa có phác đồ điều trị dài hạn nào. Hãy tạo mới phác đồ đầu tiên!"
        />
      </div>

      {/* Drawer Create Form */}
      {selectedPatientId && isDrawerOpen && (
        <CreateTreatmentPlanDrawer
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          patientId={selectedPatientId}
          patientName={selectedPatient?.fullName}
          doctors={doctors}
          plan={editingPlan}
          onSuccess={loadPlans}
        />
      )}

      {/* Modal Quản lý Hạng mục & Giai đoạn Điều trị (Kanban / Timeline) */}
      {activePlanForSteps && (
        <TreatmentStepsManager
          plan={activePlanForSteps}
          doctors={doctors}
          canEdit={canEdit}
          onClose={() => setActivePlanForSteps(null)}
        />
      )}
      {/* Modal Ký cam kết phác đồ điều trị */}
      {activePlanForSign && (
        <SignaturePadModal
          isOpen={!!activePlanForSign}
          onClose={() => setActivePlanForSign(null)}
          planName={activePlanForSign.name}
          initialPatientSignature={activePlanForSign.patientSignatureBase64}
          initialDoctorSignature={activePlanForSign.doctorSignatureBase64}
          initialConsentNotes={activePlanForSign.consentNotes}
          onSave={async (payload) => {
            await treatmentPlanService.sign(selectedPatientId, activePlanForSign.id, payload);
            await loadPlans();
          }}
        />
      )}
    </div>
  );
}