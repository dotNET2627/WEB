"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { StatusTag, type StatusVariant } from "@/components/ui/status-tag";
import { useAuth } from "@/hooks/useAuth";
import { formatDateTime } from "@/lib/format";
import { patientService } from "@/services/patient-service";
import { prescriptionService, type Prescription, type PrescriptionAction } from "@/services/prescription-service";
import type { MedicalHistoryItem, PatientDetail, PatientListItem } from "@/types/patient";
import { PrescriptionForm } from "./PrescriptionForm";
import { buttonClass, fieldClass, panelClass, primaryClass } from "./styles";

const guidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

const statuses: Record<Prescription["status"], { label: string; variant: StatusVariant }> = {
  Draft: { label: "Nháp", variant: "neutral" },
  Issued: { label: "Đã phát hành", variant: "info" },
  Cancelled: { label: "Đã hủy", variant: "danger" },
  Dispensed: { label: "Đã cấp phát", variant: "success" }
};

const actions: Record<PrescriptionAction, { label: string; description: string }> = {
  issue: { label: "Phát hành đơn", description: "Kiểm tra chẩn đoán, liều dùng và số lượng trước khi phát hành. Đơn đã phát hành được khóa chỉnh sửa." },
  cancel: { label: "Hủy đơn", description: "Đơn sẽ chuyển sang trạng thái đã hủy và vẫn xuất hiện trong hồ sơ bệnh nhân." },
  dispense: { label: "Cấp phát thuốc", description: "Hệ thống sẽ xuất thuốc từ các lô còn hạn theo thứ tự hạn dùng gần nhất và ghi giao dịch vào kho của chi nhánh." }
};

export function PrescriptionWorkspace() {
  const params = useSearchParams();
  const { user, isLoading, hasPermission } = useAuth();
  const clinicId = user?.activeClinicId;
  const patientId = params.get("patientId");
  const appointmentId = params.get("appointmentId");

  if (isLoading) return <p role="status">Đang tải đơn thuốc…</p>;
  if (!hasPermission("prescriptions.read") || !hasPermission("patients.read"))
    return <p role="alert">Bạn chưa có quyền xem đơn thuốc.</p>;
  if (!clinicId) return <p>Chọn chi nhánh để xem đơn thuốc.</p>;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Đơn thuốc</h1>
        {patientId && <Link className={buttonClass} href="/prescriptions">Đổi bệnh nhân</Link>}
      </header>
      {!patientId && <PatientSearch key={clinicId} />}
      {patientId && (!guidPattern.test(patientId) || (appointmentId && !guidPattern.test(appointmentId))) && (
        <p role="alert">Liên kết hồ sơ bệnh nhân hoặc ca khám không hợp lệ.</p>
      )}
      {patientId && guidPattern.test(patientId) && (!appointmentId || guidPattern.test(appointmentId)) && (
        <PatientPrescriptions key={`${clinicId}:${patientId}:${appointmentId}`} patientId={patientId} appointmentId={appointmentId} />
      )}
    </div>
  );
}

function PatientSearch() {
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<{ search: string; items?: PatientListItem[]; error?: string }>();
  const term = search.trim();
  const current = result?.search === term ? result : undefined;

  useEffect(() => {
    if (!term) return;
    let active = true;
    const timer = setTimeout(() => {
      patientService.getPatients({ search: term }).then((page) => {
        if (active) setResult({ search: term, items: page.items });
      }).catch((cause: Error) => {
        if (active) setResult({ search: term, error: cause.message });
      });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [term]);

  return (
    <section className={`${panelClass} max-w-2xl p-5`}>
      <label className="block space-y-2 text-sm font-medium">
        <span>Tìm bệnh nhân theo tên, mã hoặc số điện thoại</span>
        <input type="search" maxLength={200} className={fieldClass} value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      {term && !current && <p className="mt-3 text-sm" role="status">Đang tìm bệnh nhân…</p>}
      {term && current?.error && <p className="mt-3 text-sm text-red-700" role="alert">{current.error}</p>}
      {term && current?.items?.length === 0 && <p className="mt-3 text-sm">Không tìm thấy bệnh nhân.</p>}
      {term && current?.items && current.items.length > 0 && (
        <ul className="mt-3 divide-y divide-[var(--color-border)]">
          {current.items.map((item) => (
            <li key={item.id}>
              <Link className="block rounded px-2 py-3 hover:bg-slate-50" href={`/prescriptions?patientId=${item.id}`}>
                <span className="block font-semibold">{item.fullName}</span>
                <span className="text-sm text-[var(--color-text-muted)]">{[item.patientCode, item.phoneNumber].filter(Boolean).join(" · ")}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PatientPrescriptions({ patientId, appointmentId }: { patientId: string; appointmentId: string | null }) {
  const { hasPermission } = useAuth();
  const [patient, setPatient] = useState<PatientDetail>();
  const [patientError, setPatientError] = useState("");
  const [allergies, setAllergies] = useState<MedicalHistoryItem[]>();
  const [allergyError, setAllergyError] = useState("");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<{ items: Prescription[]; totalCount: number; canPrescribe: boolean }>();
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [form, setForm] = useState<"new" | Prescription>();
  const [action, setAction] = useState<PrescriptionAction>();
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    patientService.getById(patientId).then((item) => {
      if (active) setPatient(item);
    }).catch((cause: Error) => {
      if (active) setPatientError(cause.message);
    });
    patientService.getMedicalHistory(patientId).then((items) => {
      if (active) setAllergies(items.filter((item) => item.type === "allergy"));
    }).catch((cause: Error) => {
      if (active) setAllergyError(cause.message);
    });
    return () => { active = false; };
  }, [patientId]);

  useEffect(() => {
    const controller = new AbortController();
    prescriptionService.list(patientId, page, controller.signal).then((result) => {
      if (!controller.signal.aborted) setData(result);
    }).catch((cause: Error) => {
      if (!controller.signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  }, [patientId, page, revision]);

  const selected = data?.items.find((item) => item.id === selectedId) ?? data?.items[0];
  const canEdit = selected?.ownsPrescription && (selected.status === "Draft" || selected.status === "Issued");

  function reload() {
    setData(undefined);
    setError("");
    setRevision((value) => value + 1);
  }

  async function runAction() {
    if (!action || !selected || busy) return;
    setBusy(true);
    try {
      await prescriptionService.action(patientId, selected.id, action);
      reload();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Không cập nhật được đơn thuốc.");
    } finally {
      setAction(undefined);
      setBusy(false);
    }
  }

  if (patientError) return <p className="text-red-700" role="alert">{patientError}</p>;
  if (!patient) return <p role="status">Đang tải hồ sơ bệnh nhân…</p>;

  return (
    <>
      <section className={`${panelClass} space-y-2 p-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link className="font-semibold text-[var(--color-primary)] hover:underline" href={`/patients/${patientId}`}>{patient.fullName}</Link>
            {patient.patientCode && <p className="text-sm text-[var(--color-text-muted)]">{patient.patientCode}</p>}
          </div>
          {data?.canPrescribe && !form && <button type="button" className={primaryClass} onClick={() => setForm("new")}>Tạo đơn thuốc</button>}
        </div>
        <div className={allergies?.length ? "rounded-[var(--radius)] bg-amber-50 p-3 text-sm text-amber-950" : "text-sm"}>
          {allergyError ? <p role="alert">Không tải được tiền sử dị ứng. {allergyError}</p> :
            !allergies ? <p role="status">Đang tải tiền sử dị ứng…</p> :
            allergies.length === 0 ? <p>Hồ sơ chưa ghi nhận dị ứng.</p> :
            <>
              <p className="font-semibold">Dị ứng đã ghi nhận</p>
              <ul className="mt-1 list-disc pl-5">
                {allergies.map((item) => <li key={item.id}>{item.name}{item.notes && ` · ${item.notes}`}</li>)}
              </ul>
            </>}
        </div>
      </section>
      {form ? (
        <PrescriptionForm
          patientId={patientId}
          appointmentId={appointmentId}
          draft={form === "new" ? undefined : form}
          onClose={() => setForm(undefined)}
          onSaved={(id) => {
            setSelectedId(id);
            if (form === "new") setPage(1);
            setForm(undefined);
            reload();
          }}
        />
      ) : (
        <>
          {error && <p role="alert" className="text-sm text-red-700">{error} <button type="button" className="underline" onClick={reload}>Thử lại</button></p>}
          {actionError && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{actionError}</p>}
          {!data && !error && <p role="status">Đang tải đơn thuốc…</p>}
          {data?.items.length === 0 && <p className={`${panelClass} p-4 text-sm`}>Hồ sơ chưa có đơn thuốc.</p>}
          {data && selected && (
            <div className="grid gap-4 xl:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)]">
              <section className={`${panelClass} self-start`}>
                <h2 className="px-4 pt-4 font-semibold">Lịch sử đơn thuốc</h2>
                <ul className="divide-y divide-[var(--color-border)]">
                  {data.items.map((item) => (
                    <li key={item.id}>
                      <button type="button" aria-pressed={item.id === selected.id} className="w-full space-y-1 px-4 py-3 text-left hover:bg-slate-50 aria-pressed:bg-teal-50" onClick={() => {
                        setSelectedId(item.id);
                        setActionError("");
                      }}>
                        <span className="block text-sm font-semibold">{item.diagnosis}</span>
                        <span className="block text-xs text-[var(--color-text-muted)]">{formatDateTime(item.createdAt)}</span>
                        <StatusTag variant={statuses[item.status].variant}>{statuses[item.status].label}</StatusTag>
                      </button>
                    </li>
                  ))}
                </ul>
                {data.totalCount > 10 && (
                  <nav aria-label="Phân trang đơn thuốc" className="flex items-center justify-between gap-2 p-3">
                    <button type="button" className={buttonClass} disabled={page === 1} onClick={() => { setData(undefined); setPage(page - 1); }}>Trước</button>
                    <span className="text-sm">{page} / {Math.ceil(data.totalCount / 10)}</span>
                    <button type="button" className={buttonClass} disabled={page * 10 >= data.totalCount} onClick={() => { setData(undefined); setPage(page + 1); }}>Sau</button>
                  </nav>
                )}
              </section>
              <article id={selected.issuedAt && selected.status !== "Cancelled" ? "prescription-print" : undefined} className={`${panelClass} min-w-0 space-y-4 p-5 print:border-0`}>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold">Chi tiết đơn thuốc</h2>
                  <StatusTag variant={statuses[selected.status].variant}>{statuses[selected.status].label}</StatusTag>
                </div>
                <div className="text-sm">
                  <p className="break-all font-mono text-xs">{selected.code}</p>
                  <p>{patient.fullName}{patient.patientCode && ` · ${patient.patientCode}`}</p>
                  {selected.doctorName && <p>Bác sĩ {selected.doctorName}</p>}
                  {selected.issuedAt && <p>Phát hành {formatDateTime(selected.issuedAt)}</p>}
                  {selected.dispensedAt && <p>Cấp phát {formatDateTime(selected.dispensedAt)}</p>}
                </div>
                <dl className="space-y-1 text-sm">
                  <dt className="font-semibold">Chẩn đoán</dt>
                  <dd className="whitespace-pre-wrap break-words">{selected.diagnosis}</dd>
                  {selected.notes && <><dt className="font-semibold">Ghi chú</dt><dd className="whitespace-pre-wrap break-words">{selected.notes}</dd></>}
                </dl>
                <ol className="list-decimal space-y-3 border-t border-[var(--color-border)] pl-5 pt-4 text-sm">
                  {selected.lines.map((line, index) => (
                    <li key={`${selected.id}-${index}`} className="break-inside-avoid break-words">
                      <p className="font-semibold">{line.name} · {line.quantity} {line.unit}</p>
                      <p className="whitespace-pre-wrap">{line.dosage}</p>
                      {line.instructions && <p className="whitespace-pre-wrap">{line.instructions}</p>}
                    </li>
                  ))}
                </ol>
                <div className="flex flex-wrap gap-2 print:hidden">
                  {canEdit && selected.status === "Draft" && <button type="button" className={buttonClass} onClick={() => setForm(selected)}>Sửa nháp</button>}
                  {canEdit && selected.status === "Draft" && <button type="button" className={primaryClass} onClick={() => { setActionError(""); setAction("issue"); }}>{actions.issue.label}</button>}
                  {canEdit && <button type="button" className={buttonClass} onClick={() => { setActionError(""); setAction("cancel"); }}>{actions.cancel.label}</button>}
                  {selected.status === "Issued" && hasPermission("prescriptions.dispense") && (
                    selected.lines.some((line) => !line.inventoryItemId)
                      ? <p className="text-sm text-[var(--color-text-muted)]">Cấp phát tại chi nhánh chỉ áp dụng khi toàn bộ thuốc trong đơn thuộc kho.</p>
                      : <button type="button" className={primaryClass} onClick={() => { setActionError(""); setAction("dispense"); }}>{actions.dispense.label}</button>
                  )}
                  {selected.issuedAt && selected.status !== "Cancelled" && <button type="button" className={buttonClass} onClick={() => window.print()}>In đơn</button>}
                </div>
              </article>
            </div>
          )}
        </>
      )}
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
      <style>{`@media print {
        body:has(#prescription-print) > :not(:has(#prescription-print)),
        body :has(#prescription-print) > :not(:has(#prescription-print), #prescription-print) { display: none !important; }
        body :has(#prescription-print) { display: block !important; }
      }`}</style>
    </>
  );
}
