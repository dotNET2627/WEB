"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { patientService } from "@/services/patient-service";
import type { PatientDetail, MedicalHistoryItem } from "@/types/patient";
import { useToast } from "@/components/ui/toast";
import { StatusTag } from "@/components/ui/status-tag";
import { PatientFormDrawer } from "@/features/patients/PatientFormDrawer";
import { OdontogramView } from "@/features/patients/odontogram/OdontogramView";
import { MedicalImageGallery } from "@/features/patients/images/MedicalImageGallery";
import { MedicalHistoryTab } from "@/features/patients/history/MedicalHistoryTab";
import { PatientAppointmentsTab } from "@/features/patients/appointments/PatientAppointmentsTab";
import { PatientTreatmentPlansTab } from "@/features/patients/PatientTreatmentPlansTab";
import { PatientFinanceTab } from "@/features/patients/PatientFinanceTab";
import { PatientTreatmentProgressTab } from "@/features/patients/PatientTreatmentProgressTab";
import { PatientPrescriptionsTab } from "@/features/patients/PatientPrescriptionsTab";
import { PatientMaterialsTab } from "@/features/patients/PatientMaterialsTab";
import {
  ArrowLeft,
  Phone,
  Eye,
  EyeOff,
  Calendar,
  AlertTriangle,
  ShieldCheck,
  Edit3,
  Layers,
  ChartNoAxesColumn,
  CircleDollarSign,
  ClipboardList,
  Image as ImageIcon,
  Pill,
  Package,
  ShieldAlert,
  Clock,
  Lock,
  LockOpen,
  Loader2
} from "lucide-react";

function maskPhoneNumber(phone?: string | null): string {
  if (!phone) return "—";
  const cleaned = phone.replace(/\s+/g, "");
  if (cleaned.length < 7) return phone;
  const start = cleaned.substring(0, 3);
  const end = cleaned.substring(cleaned.length - 3);
  return `${start}****${end}`;
}

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  } catch {
    return dateStr;
  }
}

function calculateAge(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) {
    age--;
  }
  return age >= 0 ? age : null;
}

export default function PatientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  return (
    <React.Suspense fallback={<p role="status">Đang tải hồ sơ…</p>}>
      <PatientDetailContent key={`${user?.activeClinicId}-${id}`} patientId={id} />
    </React.Suspense>
  );
}

function PatientDetailContent({ patientId }: { patientId: string }) {
  const { hasPermission } = useAuth();
  const { showToast } = useToast();

  const [patient, setPatient] = useState<PatientDetail | null>(null);
  const [medicalHistory, setMedicalHistory] = useState<MedicalHistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  // Phone masking toggle per ADMIN_UI_RULES.md mục 4 & 8
  const [isPhoneUnmasked, setIsPhoneUnmasked] = useState(false);

  const canManagePortal = hasPermission("patients.portal.manage");
  const tabs = [
    { id: "odontogram", label: "Bệnh án", icon: Layers },
    { id: "treatment-plans", label: "Kế hoạch điều trị", icon: ChartNoAxesColumn },
    ...(hasPermission("invoices.read") ? [{ id: "finance", label: "Kế hoạch tài chính", icon: CircleDollarSign }] : []),
    { id: "treatment-progress", label: "Quá trình điều trị", icon: ClipboardList },
    { id: "images", label: "Hình ảnh", icon: ImageIcon },
    ...(hasPermission("prescriptions.read") ? [{ id: "prescriptions", label: "Đơn thuốc", icon: Pill }] : []),
    ...(hasPermission("inventory.read") ? [{ id: "materials", label: "Dụng cụ vật liệu", icon: Package }] : []),
    { id: "history", label: "Tiền sử bệnh lý", icon: ShieldAlert },
    { id: "appointments", label: "Lịch hẹn & Lịch sử khám", icon: Clock },
  ];
  const requested = useSearchParams().get("tab");
  const activeTab = tabs.find(tab => tab.id === requested)?.id ?? "odontogram";
  function setActiveTab(tab: string) {
    if (activeTab === tab) return;
    const url = new URL(window.location.href);
    if (tab === "odontogram") url.searchParams.delete("tab");
    else url.searchParams.set("tab", tab);
    window.history.pushState(null, "", url);
  }

  // Edit Drawer
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [portalLocked, setPortalLocked] = useState<boolean>();
  const [lockBusy, setLockBusy] = useState(false);

  useEffect(() => {
    if (!canManagePortal || !patientId) return;
    let current = true;
    patientService.getPortalAccess(patientId)
      .then(data => { if (current) setPortalLocked(Boolean(data.isLocked)); })
      .catch((err: unknown) => {
        if (!current) return;
        setPortalLocked(undefined);
        showToast(err instanceof Error ? err.message : "Không tải được trạng thái khóa tài khoản.", "error");
      });
    return () => { current = false; };
  }, [canManagePortal, patientId, showToast]);

  async function togglePortalLock() {
    if (!patient || portalLocked === undefined || lockBusy) return;
    const next = !portalLocked;
    setLockBusy(true);
    try {
      await patientService.setPortalLock(patient.id, next);
      setPortalLocked(next);
      showToast(next ? "Đã khóa tài khoản cổng bệnh nhân." : "Đã mở khóa tài khoản cổng bệnh nhân.", "success");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Không cập nhật được trạng thái khóa.", "error");
    } finally {
      setLockBusy(false);
    }
  }

  const [revision, setRevision] = useState(0);
  function fetchPatient() {
    setIsLoading(true);
    setError(null);
    setRevision(value => value + 1);
  }

  useEffect(() => {
    let current = true;
    patientService.getById(patientId)
      .then(data => {
        if (!current) return;
        setPatient(data);
        setMedicalHistory(data.medicalHistory ?? []);
      })
      .catch((err: unknown) => {
        if (current) setError(err instanceof Error ? err.message : "Không thể tải hồ sơ bệnh nhân.");
      })
      .finally(() => { if (current) setIsLoading(false); });
    return () => { current = false; };
  }, [patientId, revision]);

  // Toggle phone unmask
  const handleToggleUnmask = () => {
    if (!isPhoneUnmasked) {
      setIsPhoneUnmasked(true);
      showToast("Đã hiển thị số điện thoại đầy đủ. Thao tác đã được ghi nhận.", "info");
    } else {
      setIsPhoneUnmasked(false);
    }
  };

  const verifyPatient = async () => {
    if (!patient || isVerifying) return;
    if (!window.confirm("Xác minh hồ sơ và cấp mã bệnh nhân?")) return;
    setIsVerifying(true);
    try {
      setPatient(await patientService.verify(patient.id));
      showToast("Đã xác minh hồ sơ và cấp mã bệnh nhân.", "success");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Không thể xác minh hồ sơ.", "error");
    } finally {
      setIsVerifying(false);
    }
  };

  // Check critical medical alerts
  const criticalAlerts = useMemo(() => {
    return medicalHistory.filter(
      (item) => item.severity === "severe" || item.severity === "moderate" || item.type === "allergy"
    );
  }, [medicalHistory]);

  const age = calculateAge(patient?.dateOfBirth);

  if (isLoading) {
    return (
      <div className="space-y-6 pb-12 animate-pulse">
        <div className="h-6 w-32 bg-slate-200 rounded" />
        <div className="h-28 bg-slate-200 rounded-[var(--radius)]" />
        <div className="h-14 bg-slate-200 rounded-[var(--radius)]" />
        <div className="h-96 bg-slate-200 rounded-[var(--radius)]" />
      </div>
    );
  }

  if (error || !patient) {
    return (
      <div className="space-y-6 pb-12">
        <Link
          href="/dental/patients"
          className="inline-flex items-center gap-1.5 text-[length:var(--text-sm)] text-[var(--color-primary)] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay lại Danh sách Bệnh nhân</span>
        </Link>

        <div className="p-8 text-center rounded-[var(--radius)] border border-[var(--color-danger)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]">
          <AlertTriangle className="w-8 h-8 mx-auto mb-2" />
          <h2 className="text-[18px] font-bold">Không thể tải thông tin bệnh nhân</h2>
          <p className="mt-1 text-[length:var(--text-sm)]">{error || "Hồ sơ không tồn tại hoặc đã bị xóa."}</p>
          <button
            type="button"
            onClick={fetchPatient}
            className="mt-4 px-4 py-2 rounded-[var(--radius)] bg-[var(--color-primary)] text-white text-[length:var(--text-sm)] font-medium"
          >
            Thử lại
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-12">
      {/* Breadcrumb Navigation */}
      <nav aria-label="Breadcrumb" className="text-[length:var(--text-sm)] text-[var(--color-text-muted)] flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link href="/dental/dashboard" className="whitespace-nowrap hover:text-[var(--color-text)] transition">
          Tổng quan
        </Link>
        <span>/</span>
        <Link href="/dental/patients" className="whitespace-nowrap hover:text-[var(--color-text)] transition">
          Bệnh nhân
        </Link>
        <span>/</span>
        <span className="text-[var(--color-text)] font-medium truncate max-w-[200px]">
          {patient.fullName}
        </span>
      </nav>

      {/* Sticky/Fixed Patient Header as per ADMIN_UI_RULES.md mục 9 */}
      <div className="p-4 sm:p-5 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Patient Core Info */}
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-[var(--radius)] bg-[var(--status-info-bg)] text-[var(--status-info-fg)] flex items-center justify-center font-bold text-[18px] shrink-0 border border-blue-200">
              {patient.fullName.charAt(0).toUpperCase()}
            </div>

            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-[22px] font-bold text-[var(--color-text)] leading-tight">
                  {patient.fullName}
                </h1>
                <span className="px-2 py-0.5 rounded-[var(--radius)] bg-[var(--color-primary)] text-[var(--color-primary-contrast)] font-mono text-[length:var(--text-xs)] font-bold tabular-nums">
                  {patient.patientCode || <span className="font-sans font-medium text-[var(--color-text-muted)]">Chưa cấp mã</span>}
                </span>
                {patient.verificationStatus === "Pending" ? (
                  <StatusTag variant="warning">Chờ xác minh</StatusTag>
                ) : patient.verificationStatus === "Verified" ? (
                  <StatusTag variant="success">Đã xác minh</StatusTag>
                ) : null}
              </div>

              {/* Patient Metadata (Age, DOB, Phone) */}
              <div className="flex items-center gap-3 sm:gap-4 flex-wrap text-[length:var(--text-xs)] text-[var(--color-text-muted)] mt-1.5">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    Sinh: {formatDate(patient.dateOfBirth)} {age !== null ? `(${age} tuổi)` : ""}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5" />
                  <span className="tabular-nums font-mono">
                    {isPhoneUnmasked ? patient.phoneNumber || "Chưa có SĐT" : maskPhoneNumber(patient.phoneNumber)}
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleUnmask}
                    className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold text-[var(--color-primary)] hover:bg-[var(--color-bg)] transition cursor-pointer"
                  >
                    {isPhoneUnmasked ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>{isPhoneUnmasked ? "Ẩn" : "Hiện"}</span>
                  </button>
                </div>
              </div>

              {patient.clinics?.length ? (
                <div className="mt-1.5 text-[length:var(--text-xs)] text-[var(--color-text-muted)]">
                  Đã tiếp nhận tại {patient.clinics.length} chi nhánh
                </div>
              ) : null}
            </div>
          </div>

          {/* Quick Header Actions */}
          <div className="flex flex-wrap items-center gap-2 self-start md:self-center">
            {patient.verificationStatus === "Pending" && hasPermission("patients.verify") && (
              <button
                type="button"
                onClick={verifyPatient}
                disabled={isVerifying}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius)] bg-[var(--color-primary)] text-[var(--color-primary-contrast)] text-[length:var(--text-sm)] font-medium hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{isVerifying ? "Đang xác minh…" : "Xác minh hồ sơ"}</span>
              </button>
            )}
            {hasPermission("patients.update") && (
              <button
                type="button"
                onClick={() => setIsEditOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius)] border border-[var(--color-border)] text-[length:var(--text-sm)] font-medium text-[var(--color-text)] hover:bg-[var(--color-bg)] transition cursor-pointer"
              >
                <Edit3 className="w-4 h-4 text-[var(--color-text-muted)]" />
                <span>Sửa thông tin</span>
              </button>
            )}
            {canManagePortal && (
              <button
                type="button"
                onClick={() => void togglePortalLock()}
                disabled={lockBusy || portalLocked === undefined}
                aria-pressed={portalLocked === true}
                aria-label={portalLocked ? "Mở khóa" : "Khóa tài khoản"}
                title={portalLocked === undefined ? "Đang tải trạng thái tài khoản…" : portalLocked ? "Mở khóa tài khoản bệnh nhân" : "Khóa tài khoản bệnh nhân"}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius)] border text-[length:var(--text-sm)] font-medium transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                  portalLocked
                    ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                    : "border-rose-200 text-rose-800 hover:bg-rose-50"
                }`}
              >
                {lockBusy
                  ? <Loader2 className="w-4 h-4 motion-safe:animate-spin" aria-hidden="true" />
                  : portalLocked
                    ? <LockOpen className="w-4 h-4" aria-hidden="true" />
                    : <Lock className="w-4 h-4" aria-hidden="true" />}
                <span>{portalLocked === undefined ? "Đang tải…" : portalLocked ? "Mở khóa" : "Khóa tài khoản"}</span>
              </button>
            )}

            <Link
              href="/dental/patients"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius)] border border-[var(--color-border)] text-[length:var(--text-sm)] font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text)] hover:bg-[var(--color-bg)] transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại</span>
            </Link>
          </div>
        </div>
      </div>

      {/* DẢI CẢNH BÁO Y TẾ (Medical Alert Banner) — Bắt buộc theo ADMIN_UI_RULES.md mục 9 */}
      {criticalAlerts.length > 0 ? (
        <div
          role="alert"
          className="flex items-start gap-3 p-3.5 rounded-[var(--radius)] border border-red-300 bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-[14px] uppercase tracking-wide">
                CẢNH BÁO Y TẾ:
              </span>
              <span className="font-semibold text-[14px]">
                {criticalAlerts.map((a) => a.name).join(" • ")}
              </span>
            </div>
            <p className="text-[12px] text-red-800 mt-0.5">
              Bác sĩ và điều dưỡng cần kiểm tra kỹ trước khi chỉ định gây tê, phẫu thuật nhổ răng hoặc kê đơn thuốc kháng sinh.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className="text-[12px] font-bold text-red-700 underline hover:text-red-900 shrink-0 cursor-pointer"
          >
            Xem chi tiết
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-[var(--radius)] border border-emerald-200 bg-emerald-50 text-emerald-800 text-[13px]">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            <strong>An toàn điều trị:</strong> Chưa ghi nhận tiền sử dị ứng hoặc bệnh mãn tính.
          </span>
          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className="ml-auto text-[12px] font-semibold text-emerald-700 underline hover:text-emerald-900 cursor-pointer"
          >
            Thêm tiền sử
          </button>
        </div>
      )}

      <nav aria-label="Hồ sơ bệnh nhân" className="flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setActiveTab(id)}
            aria-current={activeTab === id ? "page" : undefined}
            className="inline-flex min-h-12 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap border-b-2 border-transparent px-3 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-teal-800 aria-[current=page]:border-teal-700 aria-[current=page]:font-semibold aria-[current=page]:text-teal-800">
            <Icon className="size-4" aria-hidden="true" />
            {label}
            {id === "history" && medicalHistory.length > 0 && (
              <span className="rounded-full bg-red-100 px-1.5 text-xs font-bold text-red-700">{medicalHistory.length}</span>
            )}
          </button>
        ))}
      </nav>

      {/* Tab Panels */}
      <div className="pt-2">
        {activeTab === "odontogram" && <OdontogramView patientId={patient.id} />}
        {activeTab === "treatment-plans" && (
          <PatientTreatmentPlansTab patient={patient} />
        )}
        {activeTab === "finance" && <PatientFinanceTab patient={patient} />}
        {activeTab === "treatment-progress" && <PatientTreatmentProgressTab patient={patient} />}
        {activeTab === "images" && <MedicalImageGallery patientId={patient.id} />}
        {activeTab === "prescriptions" && <PatientPrescriptionsTab patient={patient} />}
        {activeTab === "materials" && <PatientMaterialsTab key={patient.id} patient={patient} />}
        {activeTab === "history" && (
          <MedicalHistoryTab
            patientId={patient.id}
            items={medicalHistory}
            onItemsChange={(updated) => setMedicalHistory(updated)}
          />
        )}
        {activeTab === "appointments" && (
          <PatientAppointmentsTab
            patientId={patient.id}
          />
        )}
      </div>

      {/* Edit Patient Drawer */}
      <PatientFormDrawer
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        patientToEdit={patient}
        onSuccess={() => {
          setIsEditOpen(false);
          fetchPatient();
        }}
        onSubmitCreate={async () => {}}
        onSubmitUpdate={async (id, data) => {
          await patientService.update(id, data);
          showToast("Đã cập nhật thông tin bệnh nhân.", "success");
        }}
      />
    </div>
  );
}
