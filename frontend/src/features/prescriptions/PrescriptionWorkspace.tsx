"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StatusTag, type StatusVariant } from "@/components/ui/status-tag";
import { useAuth } from "@/hooks/useAuth";
import { formatDateTime } from "@/lib/format";
import { patientService } from "@/services/patient-service";
import { prescriptionService, type Prescription, type PrescriptionAction } from "@/services/prescription-service";
import type { MedicalHistoryItem, PatientDetail, PatientListItem } from "@/types/patient";
import { PrescriptionForm } from "./PrescriptionForm";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { buttonClass, fieldClass, panelClass, primaryClass } from "./styles";
import { Search, Filter, ChevronDown, ChevronUp, RefreshCw } from "lucide-react";

const guidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

const statuses: Record<Prescription["status"], { label: string; variant: StatusVariant }> = {
  Draft: { label: "Nháp", variant: "neutral" },
  Issued: { label: "Đã phát hành", variant: "info" },
  Cancelled: { label: "Đã hủy", variant: "danger" },
  Dispensed: { label: "Đã cấp phát", variant: "success" }
};

export const actions: Record<PrescriptionAction, { label: string; description: string }> = {
  issue: { label: "Phát hành đơn", description: "Kiểm tra chẩn đoán, liều dùng và số lượng trước khi phát hành. Đơn đã phát hành được khóa chỉnh sửa." },
  cancel: { label: "Hủy đơn", description: "Đơn sẽ chuyển sang trạng thái đã hủy và vẫn xuất hiện trong hồ sơ bệnh nhân." },
  "post-stock": { label: "Xuất kho", description: "Chỉ xác nhận nếu chưa xuất thủ công cho đơn này. Kho sẽ trừ ngay số lượng trên." },
  dispense: { label: "Cấp phát thuốc", description: "Xác nhận đã giao thuốc. Đơn đã xuất kho sẽ không bị trừ lần nữa." }
};

const statusOptions = [
  { value: "", label: "Tất cả trạng thái" },
  { value: "Draft", label: "Nháp" },
  { value: "Issued", label: "Đã phát hành" },
  { value: "Cancelled", label: "Đã hủy" },
  { value: "Dispensed", label: "Đã cấp phát" }
] as const;

export function PrescriptionWorkspace() {
  const { user, isLoading, hasPermission } = useAuth();
  const clinicId = user?.activeClinicId;

  if (isLoading) return <p role="status">Đang tải đơn thuốc…</p>;
  if (!hasPermission("prescriptions.read") || !hasPermission("patients.read"))
    return <p role="alert">Bạn chưa có quyền xem đơn thuốc.</p>;
  if (!clinicId) return <p>Chọn chi nhánh để xem đơn thuốc.</p>;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Đơn thuốc - Tất cả bệnh nhân</h1>
      </header>
      <AllPrescriptionsList key={clinicId} clinicId={clinicId} />
    </div>
  );
}

function AllPrescriptionsList({ clinicId }: { clinicId: string }) {
  const { hasPermission, user } = useAuth();
  const searchParams = useSearchParams();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [patientFilter, setPatientFilter] = useState("");
  const [doctorFilter, setDoctorFilter] = useState("");
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<{ items: Prescription[]; totalCount: number; canPrescribe: boolean }>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [form, setForm] = useState<"new" | Prescription>();
  const [newPatientId, setNewPatientId] = useState("");
  const [newAppointmentId, setNewAppointmentId] = useState<string | null>(null);
  const [action, setAction] = useState<PrescriptionAction>();
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [patients, setPatients] = useState<PatientListItem[]>([]);
  const [doctors, setDoctors] = useState<{ id: string; label: string }[]>([]);

  // Load patients for filter dropdown
  useEffect(() => {
    patientService.getPatients({ page: 1, pageSize: 100 }).then((res) => setPatients(res.items));
  }, []);

  // Load doctors for filter dropdown
  useEffect(() => {
    import("@/services/doctor-service").then(({ doctorService }) =>
      doctorService.getDoctors({ page: 1, pageSize: 100 }).then((res) =>
        setDoctors(res.items.map((d) => ({ id: d.id, label: `${d.doctorName || "Bác sĩ"} (${d.specialty || "Chưa có chuyên khoa"})` })))
      )
    );
  }, []);

  // Open the create form pre-filled when arriving from an appointment
  useEffect(() => {
    const patientId = searchParams.get("patientId");
    if (!patientId || !guidPattern.test(patientId)) return;
    setNewPatientId(patientId);
    setNewAppointmentId(searchParams.get("appointmentId"));
    setForm("new");
  }, [searchParams]);

  const fetchData = useCallback(async (controller: AbortController) => {
    setLoading(true);
    setError("");
    try {
      const result = await prescriptionService.listAll(
        {
          page,
          pageSize,
          patientId: patientFilter || undefined,
          doctorId: doctorFilter || undefined,
          status: statusFilter || undefined,
        },
        controller.signal
      );
      if (!controller.signal.aborted) {
        setData(result);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "Không tải được danh sách đơn thuốc.");
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [page, pageSize, patientFilter, doctorFilter, statusFilter]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchData(controller);
    return () => controller.abort();
  }, [fetchData, revision]);

  const selected = data?.items.find((item) => item.id === selectedId) ?? data?.items[0];
  const canEdit = Boolean(selected?.ownsPrescription && (selected.status === "Draft" || selected.status === "Issued"));

  function reload() {
    setRevision((value) => value + 1);
  }

  async function runAction() {
    if (!action || !selected || busy) return;
    setBusy(true);
    try {
      await prescriptionService.action(selected.patientId, selected.id, action);
      reload();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Không cập nhật được đơn thuốc.");
    } finally {
      setAction(undefined);
      setBusy(false);
    }
  }

  const handleSearchChange = (value: string) => {
    setSearch(value);
  };

  const handlePatientSelect = (value: string) => {
    setPatientFilter(value);
    setPage(1);
  };

  const handleDoctorSelect = (value: string) => {
    setDoctorFilter(value);
    setPage(1);
  };

  const handleStatusChange = (value: string) => {
    setStatusFilter(value);
    setPage(1);
  };

  const clearFilters = () => {
    setSearch("");
    setPatientFilter("");
    setDoctorFilter("");
    setStatusFilter("");
    setPage(1);
  };

  const hasActiveFilters = search || patientFilter || doctorFilter || statusFilter;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <section className={`${panelClass} p-4 space-y-4`}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[200px] max-w-md">
            <SearchableSelect<PatientListItem>
              value={patientFilter}
              onChange={handlePatientSelect}
              placeholder="Tìm bệnh nhân (tên, mã, SĐT)..."
              className="w-full"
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
          </div>

          <div className="flex-1 min-w-[180px] max-w-xs">
            <select
              value={doctorFilter}
              onChange={(e) => handleDoctorSelect(e.target.value)}
              className={fieldClass}
            >
              <option value="">Tất cả bác sĩ</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>{d.label}</option>
              ))}
            </select>
          </div>

          <div className="flex-1 min-w-[160px] max-w-sm">
            <select
              value={statusFilter}
              onChange={(e) => handleStatusChange(e.target.value)}
              className={fieldClass}
            >
              {statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFilters(!showFilters)}
              className={`${buttonClass} ${showFilters ? "bg-brand text-white" : ""}`}
            >
              <Filter className="h-4 w-4 mr-1" /> Bộ lọc
            </button>
            <button type="button" onClick={reload} disabled={loading} className={buttonClass}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            {!form && (
              <button
                type="button"
                className={primaryClass}
                onClick={() => {
                  setNewPatientId("");
                  setNewAppointmentId(null);
                  setForm("new");
                }}
              >
                Tạo đơn thuốc mới
              </button>
            )}
          </div>
        </div>

        {/* Advanced filters */}
        {showFilters && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 p-3 bg-slate-50 rounded-lg border border-slate-200">
            <div className="sm:col-span-2">
              <label className="block space-y-1 text-sm font-medium">
                <span>Tìm kiếm nhanh (mã đơn, chẩn đoán)</span>
                <input
                  type="search"
                  maxLength={200}
                  className={fieldClass}
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Nhập từ khóa..."
                />
              </label>
            </div>
            <div>
              <button type="button" onClick={clearFilters} className={`${buttonClass} w-full`} disabled={!hasActiveFilters}>
                Xóa bộ lọc
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Prescription List Table */}
      {error && <p role="alert" className="text-sm text-red-700">{error} <button type="button" className="underline" onClick={reload}>Thử lại</button></p>}
      {actionError && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{actionError}</p>}
      {!data && !error && !loading && <p role="status">Đang tải đơn thuốc…</p>}
      {loading && <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand" /></div>}

      {data && (
        <>
          {data.items.length === 0 && (
            <div className={`${panelClass} p-8 text-center text-sm text-slate-500`}>
              Chưa có đơn thuốc nào.
            </div>
          )}
          {data.items.length > 0 && (
            <div className={`${panelClass} overflow-hidden`}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[840px] text-sm" role="grid">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 text-left font-semibold text-slate-700">Mã đơn</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-700">Bệnh nhân</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-700">Chẩn đoán</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-700">Bác sĩ</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-700">Trạng thái</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-700">Ngày tạo</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-700 w-32">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.items.map((item) => (
                      <tr
                        key={item.id}
                        className={selected?.id === item.id ? "bg-brand-soft/50" : "hover:bg-slate-50"}
                        onClick={() => { setSelectedId(item.id); setActionError(""); }}
                      >
                        <td className="px-4 py-3 font-mono text-xs text-slate-900">{item.code}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{item.patientName || "Đang tải..."}</div>
                          {item.patientCode && <div className="text-xs text-slate-500">{item.patientCode}</div>}
                        </td>
                        <td className="px-4 py-3 max-w-xs truncate">{item.diagnosis}</td>
                        <td className="px-4 py-3 text-slate-600">{item.doctorName || item.requestedDoctorName || "—"}</td>
                        <td className="px-4 py-3">
                          <StatusTag variant={statuses[item.status].variant}>{statuses[item.status].label}</StatusTag>
                        </td>
                        <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{item.header?.date.split("-").reverse().join("/") ?? formatDateTime(item.createdAt)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              className="p-1.5 rounded hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                              onClick={(e) => { e.stopPropagation(); setSelectedId(item.id); setActionError(""); }}
                              title="Xem chi tiết"
                            >
                              <ChevronDown className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {data.totalCount > pageSize && (
                <nav aria-label="Phân trang đơn thuốc" className="flex items-center justify-between gap-2 p-3 border-t border-slate-200">
                  <div className="text-sm text-slate-600">
                    Hiển thị {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, data.totalCount)} / {data.totalCount}
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={pageSize}
                      onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                      className="text-sm border border-slate-300 rounded px-2 py-1"
                    >
                      <option value={10}>10 / trang</option>
                      <option value={20}>20 / trang</option>
                      <option value={50}>50 / trang</option>
                      <option value={100}>100 / trang</option>
                    </select>
                    <button type="button" className={buttonClass} disabled={page === 1} onClick={() => setPage(page - 1)}>Trước</button>
                    <span className="text-sm px-2">Trang {page} / {Math.ceil(data.totalCount / pageSize)}</span>
                    <button type="button" className={buttonClass} disabled={page * pageSize >= data.totalCount} onClick={() => setPage(page + 1)}>Sau</button>
                  </div>
                </nav>
              )}
            </div>
          )}

          {/* Detail Panel - Slide in from right or show below on mobile */}
          {data && selected && (
            <div className="xl:fixed xl:inset-y-0 xl:right-0 xl:w-[480px] xl:z-50 xl:bg-white xl:border-l xl:border-slate-200 xl:shadow-xl hidden xl:block">
              <div className="flex flex-col h-full">
                <div className="sticky top-0 bg-white border-b border-slate-200 p-4 flex items-center justify-between">
                  <h2 className="font-semibold">Chi tiết đơn thuốc</h2>
                  <button type="button" onClick={() => setSelectedId("")} className="p-1 rounded hover:bg-slate-100">
                    <ChevronUp className="h-5 w-5" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-4" id={selected.issuedAt && selected.status !== "Cancelled" ? "prescription-print" : undefined}>
                  <PrescriptionDetail
                    prescription={selected}
                    patientName={selected.patientName || ""}
                    patientCode={selected.patientCode || ""}
                    canEdit={canEdit}
                    onEdit={() => setForm(selected)}
                    onAction={(act) => { setActionError(""); setAction(act); }}
                    onPrint={() => window.print()}
                    hasPermission={hasPermission}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Mobile Detail Panel */}
          {data && selected && (
            <div className="xl:hidden {panelClass} mt-4 space-y-4 p-4" id={selected.issuedAt && selected.status !== "Cancelled" ? "prescription-print" : undefined}>
              <PrescriptionDetail
                prescription={selected}
                patientName={selected.patientName || ""}
                patientCode={selected.patientCode || ""}
                canEdit={canEdit}
                onEdit={() => setForm(selected)}
                onAction={(act) => { setActionError(""); setAction(act); }}
                onPrint={() => window.print()}
                hasPermission={hasPermission}
              />
            </div>
          )}
        </>
      )}

      {/* Form Drawer/Modal */}
      {form && (
        <PrescriptionForm
          patientId={form === "new" ? newPatientId : form.patientId}
          appointmentId={form === "new" ? newAppointmentId : form.appointmentId}
          draft={form === "new" ? undefined : form}
          onClose={() => { setForm(undefined); setSelectedId(""); }}
          onSaved={(id) => {
            setSelectedId(id);
            if (form === "new") setPage(1);
            setForm(undefined);
            reload();
          }}
        />
      )}

      {/* Confirm Dialog */}
      {action && (
        <ConfirmDialog
          isOpen
          title={actions[action].label}
          description={actions[action].description}
          confirmLabel={actions[action].label}
          isDestructive={action === "cancel"}
          isLoading={busy}
          onClose={() => setAction(undefined)}
          onConfirm={runAction}
        />
      )}

      <style jsx>{`
        @media print {
          body:has(#prescription-print) > :not(:has(#prescription-print)),
          body :has(#prescription-print) > :not(:has(#prescription-print), #prescription-print) { display: none !important; }
          body :has(#prescription-print) { display: block !important; }
        }
      `}</style>
    </div>
  );
}

export function PrescriptionDetail({
  prescription,
  patientName,
  patientCode,
  canEdit,
  onEdit,
  onAction,
  onPrint,
  hasPermission,
}: {
  prescription: Prescription;
  patientName: string;
  patientCode: string;
  canEdit: boolean;
  onEdit: () => void;
  onAction: (action: PrescriptionAction) => void;
  onPrint?: () => void;
  hasPermission: (p: string) => boolean | undefined;
}) {
  return (
    <article className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Chi tiết đơn thuốc</h2>
        <StatusTag variant={statuses[prescription.status].variant}>{statuses[prescription.status].label}</StatusTag>
      </div>
      <div className="text-sm space-y-1">
        <p className="break-all font-mono text-xs">{prescription.code}</p>
        <p>{patientName}{patientCode && ` · ${patientCode}`}</p>
        {prescription.doctorName && <p>Bác sĩ {prescription.doctorName}</p>}
        {!prescription.doctorName && prescription.requestedDoctorName && <p>Chờ {prescription.requestedDoctorName} duyệt</p>}
        {prescription.header && <p>Ngày lập {prescription.header.date.split("-").reverse().join("/")} · Ngày in {prescription.header.printDate.split("-").reverse().join("/")}</p>}
        {prescription.issuedAt && <p>Phát hành {formatDateTime(prescription.issuedAt)}</p>}
        {prescription.dispensedAt && <p>Cấp phát {formatDateTime(prescription.dispensedAt)}</p>}
      </div>
      <dl className="space-y-1 text-sm border-t border-slate-200 pt-4">
        <dt className="font-semibold">Chẩn đoán</dt>
        <dd className="whitespace-pre-wrap break-words">{prescription.diagnosis}</dd>
        {prescription.notes && <><dt className="font-semibold">Ghi chú</dt><dd className="whitespace-pre-wrap break-words">{prescription.notes}</dd></>}
      </dl>
      <ol className="list-decimal space-y-3 border-t border-slate-200 pl-5 pt-4 text-sm">
        {prescription.lines.map((line, index) => (
          <li key={`${prescription.id}-${index}`} className="break-inside-avoid break-words">
            <p className="font-semibold">{line.name} · {line.quantity} {line.unit}</p>
            <p className="whitespace-pre-wrap">{line.dosage}</p>
            {line.instructions && <p className="whitespace-pre-wrap">{line.instructions}</p>}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
        {prescription.status === "Draft" && (canEdit || prescription.canEditDraft) && (
          <button type="button" className={buttonClass} onClick={onEdit}>Chỉnh sửa đơn thuốc</button>
        )}
        {canEdit && prescription.status === "Draft" && (
          <button type="button" className={primaryClass} onClick={() => onAction("issue")}>{actions.issue.label}</button>
        )}
        {canEdit && <button type="button" className={buttonClass} onClick={() => onAction("cancel")}>{actions.cancel.label}</button>}
        {prescription.status === "Issued" && !!hasPermission("prescriptions.dispense") && (
          prescription.lines.some((line) => !line.inventoryItemId)
            ? <p className="text-sm text-slate-500 self-center">Cấp phát tại chi nhánh chỉ áp dụng khi toàn bộ thuốc trong đơn thuộc kho.</p>
            : <button type="button" className={primaryClass} onClick={() => onAction("dispense")}>{actions.dispense.label}</button>
        )}
        {onPrint && prescription.issuedAt && prescription.status !== "Cancelled" && <button type="button" className={buttonClass} onClick={onPrint}>In đơn</button>}
      </div>
    </article>
  );
}
