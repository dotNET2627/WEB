"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { Plus, Trash2, Upload, X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { doctorService } from "@/services/doctor-service";
import { dentalServiceApi } from "@/services/dental-service";
import type { Doctor } from "@/types/doctor";
import type { DentalService, ServiceCategory } from "@/types/service";
import { Drawer } from "@/components/ui/drawer";
import { clinicDate, formatVND } from "@/lib/format";
import { balance, financeService, type Choice, type Receipt } from "@/services/patient-finance";
import { PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/types/invoice";
import type { PatientDetail } from "@/types/patient";

type Row = { key: string; amount: string; note: string; doctorId: string; category?: string };
function makeRow(doctorId: string, line?: Choice): Row {
  return { key: line?.key ?? "", amount: line ? String(balance(line)) : "", note: "", doctorId };
}

async function listDoctors(clinicId: string) {
  const doctors: Doctor[] = [];
  for (let page = 1; ; page++) {
    const result = await doctorService.getDoctors({ clinicId, page, pageSize: 100 });
    doctors.push(...result.items);
    if (!result.items.length || doctors.length >= result.totalCount) return doctors;
  }
}
const round = (amount: number) => Math.round(amount * 100) / 100;
const sum = (rows: Row[]) => round(rows.reduce((n, row) => n + Number(row.amount), 0));
const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal focus:border-teal-700 focus:outline-teal-700 disabled:bg-slate-50";
const label = "flex min-w-0 flex-col gap-1.5 font-medium";

async function jpeg(file: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw Error("Chọn ảnh JPG, PNG hoặc WebP tối đa 8 MB.");
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL("image/jpeg", 0.82).split(",")[1];
}

function ReceiptImage({ patientId, receiptId }: { patientId: string; receiptId: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    financeService.image(patientId, receiptId).then(blob => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [patientId, receiptId]);
  if (!url) return <span className="text-xs">{failed ? "Không tải được ảnh đã lưu" : "Đang tải ảnh…"}</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" title="Xem ảnh chứng từ">
      <Image unoptimized src={url} width={64} height={56} alt="Chứng từ đã lưu" className="h-14 w-16 rounded-lg object-cover" />
    </a>
  );
}

export function PatientReceiptForm({ patient, receipt, staff, choices, selected, canIssue, reconcileTransfer, onClose, onSuccess }: {
  patient: PatientDetail; receipt?: Receipt; staff: string; choices: Choice[]; selected: Choice[]; canIssue: boolean; reconcileTransfer: boolean;
  onClose: () => void; onSuccess: () => void;
}) {
  const { user, hasPermission } = useAuth();
  const clinicId = user?.activeClinicId;
  const canListDoctors = hasPermission("doctors.read");
  const primary = patient.primaryDoctorName ? patient.primaryDoctorId ?? "" : "";
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [services, setServices] = useState<DentalService[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [catalogError, setCatalogError] = useState(false);
  const [doctorError, setDoctorError] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let current = true;
    const doctorsRequest = clinicId && canListDoctors
      ? listDoctors(clinicId).then(list => { if (current) setDoctors(list); })
        .catch(() => { if (current) setDoctorError(true); })
      : Promise.resolve();
    const catalogRequest = Promise.all([dentalServiceApi.getActiveServices(), dentalServiceApi.getCategories()])
      .then(([items, groups]) => {
        if (current) {
          setServices(items);
          setCategories(groups);
        }
      }).catch(() => { if (current) setCatalogError(true); });
    Promise.all([doctorsRequest, catalogRequest]).then(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [clinicId, canListDoctors]);

  const [requestId] = useState(() => crypto.randomUUID());
  const saved = receipt?.items.length ? receipt.items : receipt?.suggestedItems ?? [];
  const original = new Map(saved.map(item => [item.key, item]));
  // The current payment can be redistributed, but amounts from other receipts stay paid.
  const limit = (line: Choice) => round(balance(line) + (original.get(line.key)?.amount ?? 0));
  const [allocating, setAllocating] = useState(saved.length > 0);
  const [rows, setRows] = useState<Row[]>(() => {
    if (!receipt) {
      const owing = selected.filter(line => balance(line) > 0);
      return owing.length ? owing.map(line => makeRow(primary, line)) : [makeRow(primary)];
    }
    return saved.length ? saved.map(item => ({
      key: item.key, amount: String(item.amount), doctorId: item.doctorId ?? "", note: item.note ?? "",
    })) : [makeRow(primary)];
  });
  const [total, setTotal] = useState(() => String(receipt?.amount ?? ""));
  const [date, setDate] = useState(() => clinicDate(receipt ? new Date(receipt.paidAt) : new Date()));
  const [method, setMethod] = useState<PaymentMethod>(receipt?.method ?? "Cash");
  const [source, setSource] = useState(receipt ? receipt.source ?? "" : "Bệnh nhân");
  const [note, setNote] = useState(receipt?.note ?? "");
  const [file, setFile] = useState<File>();
  const [removeImage, setRemoveImage] = useState(false);
  const hasImage = receipt?.hasImage && !removeImage && !file;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const catalog: Choice[] = canIssue ? services.map(service => ({
    key: "service:" + service.id, serviceId: service.id, description: service.name,
    quantity: 1, unitPrice: service.unitPrice, total: service.unitPrice, paid: 0, paidConfirmed: false,
    group: "Dịch vụ mới", needsInvoice: true,
  })) : [];
  const byKey = new Map([...choices, ...catalog].map(l => [l.key, l]));
  const serviceById = new Map(services.map(s => [s.id, s]));
  const categoryOf = (line: Choice) => serviceById.get(line.serviceId ?? "")?.categoryId || "other";
  const groups = new Map(categories.map(c => [c.id, c.name]));
  for (const s of services) {
    if (s.categoryId && !groups.has(s.categoryId)) groups.set(s.categoryId, s.categoryName || "Nhóm khác");
  }
  if ([...byKey.values()].some(l => categoryOf(l) === "other")) groups.set("other", "Chưa phân nhóm");
  const debtOnly = total !== "" && Number(total) === 0;
  const appliedRows = allocating ? rows.filter(r => debtOnly ? !!r.key : Number(r.amount) > 0) : [];
  const validTotal = Number(total) > 0 || (debtOnly && appliedRows.length > 0);
  const allocated = sum(appliedRows);
  const difference = round(Number(total) - allocated);
  const issuing = appliedRows.filter(row => byKey.get(row.key)?.needsInvoice);

  function distribute(value: string, next: Row[]) {
    setTotal(value);
    let left = Math.max(0, Number(value));
    setRows(next.map(row => {
      const line = byKey.get(row.key);
      const amount = line ? Math.min(left, limit(line)) : 0;
      left = round(left - amount);
      return { ...row, amount: String(amount || "") };
    }));
  }

  function update(next: Row[]) {
    setRows(next);
    setTotal(String(sum(next)));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!validTotal || difference < 0 || appliedRows.some(r => !byKey.has(r.key) || Number(r.amount) > limit(byKey.get(r.key)!))) {
      setError("Số tiền phân bổ không được vượt số tiền thu hoặc số còn nợ của thủ thuật.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const payment = {
        date, method, amount: Number(total), source, note, image: file ? await jpeg(file) : undefined,
        items: appliedRows.map(r => ({
          key: r.key, amount: Number(r.amount), note: r.note, doctorId: r.doctorId || null,
          catalogPrice: r.key.startsWith("service:") ? byKey.get(r.key)?.unitPrice : undefined,
        })),
      };
      if (receipt) await financeService.edit(patient.id, receipt, { ...payment, unallocate: !appliedRows.length, removeImage: removeImage && !file });
      else await financeService.collect(patient.id, { ...payment, requestId });
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa lưu được phiếu thu.");
      setBusy(false);
    }
  }

  return (
    <Drawer isOpen width="full" title={receipt ? "Chỉnh sửa phiếu thu" : "Tạo phiếu thu"} description={patient.fullName} onClose={() => { if (!busy) onClose(); }}
      footer={<div className="flex w-full flex-wrap items-center justify-end gap-3">
        {error && <span role="alert" className="mr-auto text-sm text-red-700">{error}</span>}
        <button type="button" disabled={busy} onClick={onClose} className="ui-button">Đóng</button>
        <button type="submit" form="patient-receipt" disabled={busy || (allocating && loading) || !validTotal || difference < 0} className="ui-button-primary">
          {busy ? "Đang lưu…" : receipt ? "Lưu thay đổi" : "Lưu phiếu thu"}
        </button>
      </div>}>
      <form id="patient-receipt" onSubmit={submit} className="space-y-5 text-sm text-slate-900">
        <fieldset disabled={busy} className="grid min-w-0 gap-x-5 gap-y-3 sm:grid-cols-2">
          <label className={label}>Ngày thu
            <input className={field} type="date" required value={date} max={clinicDate()} onChange={e => setDate(e.target.value)} /></label>
          <label className={label}>Nhân viên thu<input className={field} value={receipt ? receipt.collector ?? "" : staff} placeholder="Chưa ghi nhận" disabled /></label>
          <label className={label}>Nguồn thu
            <input className={field} value={source} onChange={e => setSource(e.target.value)} maxLength={160} list="receipt-source" /></label>
          <datalist id="receipt-source"><option>Bệnh nhân</option><option>Người thân</option><option>Bảo hiểm</option></datalist>
          <label className={label}>Tiền thanh toán (VNĐ)
            <input className={field} type="number" min="0" step="0.01" required value={total}
              placeholder="Nhập số tiền thu" onChange={e => allocating ? distribute(e.target.value, rows) : setTotal(e.target.value)} /></label>
          <label className={label}>Trừ vào công nợ
            <select className={field} aria-label="Trừ vào công nợ" value={allocating ? "yes" : "no"}
              onChange={e => {
                const enabled = e.target.value === "yes";
                if (enabled && sum(rows) !== Number(total)) {
                  if (total) distribute(total, rows);
                  else setTotal(String(sum(rows) || ""));
                }
                setAllocating(enabled);
                setError("");
              }}>
              <option value="no">Không · Lưu phiếu chưa phân bổ</option>
              <option value="yes">Có · Phân bổ theo thủ thuật</option>
            </select></label>
          <label className={label}>Hình thức
            <select className={field} value={method} onChange={e => setMethod(e.target.value as PaymentMethod)}>
              {Object.entries(PAYMENT_METHOD_LABELS).map(([v, title]) => <option key={v} value={v}
                disabled={reconcileTransfer && v === "Transfer"}>{v === "Transfer" ? (reconcileTransfer ? "Chuyển khoản · Đối soát tại hóa đơn" : "Chuyển khoản") : title}</option>)}
            </select></label>
          <label className={label}>Nội dung thu<textarea className={field} rows={2} maxLength={1000}
            value={note} placeholder="Nhập nội dung thu" onChange={e => setNote(e.target.value)} /></label>
          <div className={label}>Hình ảnh
            <div className="flex items-center gap-2">
              {hasImage && <ReceiptImage patientId={patient.id} receiptId={receipt.id} />}
              <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 p-2 text-teal-800 hover:bg-teal-50 focus-within:ring-2">
                <Upload className="size-4 shrink-0" /><span className="truncate">{file?.name || (hasImage ? "Thay ảnh" : "Tải hình")}</span>
                <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp"
                  onChange={e => { setFile(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {hasImage && <button type="button" aria-label="Bỏ ảnh đã lưu" onClick={() => setRemoveImage(true)}><X className="size-5" /></button>}
              {removeImage && !file && <button type="button" className="text-xs text-teal-800" onClick={() => setRemoveImage(false)}>Khôi phục ảnh</button>}
              {file && <button type="button" aria-label="Bỏ ảnh" onClick={() => setFile(undefined)}><X className="size-5" /></button>}
            </div>
          </div>
        </fieldset>
        {!allocating ? (
          <p className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600">
            {saved.length > 0
              ? "Khi lưu, phiếu sẽ được tách khỏi các hóa đơn đã chọn. Các hóa đơn vẫn được giữ."
              : "Bạn có thể lưu ngay và phân bổ sau. Chọn “Có” ở mục Trừ vào công nợ để phân bổ theo thủ thuật."}
          </p>
        ) : <fieldset disabled={busy} className="min-w-0 space-y-3">
          {loading && <p role="status">Đang tải bác sĩ và dịch vụ…</p>}
          {doctorError && <p role="alert">Không tải được danh sách bác sĩ. Hãy mở lại phiếu để thử lại.</p>}
          {catalogError && <p role="alert">Không tải được danh mục dịch vụ. Hãy mở lại phiếu để thử lại.</p>}
          {!canListDoctors && <p role="status">Tài khoản cần quyền xem bác sĩ để chọn người khác.</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">Phân bổ phiếu thu <span className="text-sm font-normal text-slate-500">(tùy chọn)</span></h3>
            <div aria-live="polite" className="flex flex-wrap gap-3 tabular-nums">
              <span>Đã phân bổ <b className="text-emerald-700">{formatVND(allocated)}</b></span>
              <span>Chưa phân bổ <b className={difference < 0 ? "text-red-700" : "text-slate-600"}>{formatVND(difference)}</b></span>
            </div>
          </div>
          <p className="text-xs text-slate-600">Tiền thu được chia từ trên xuống. Phần chưa phân bổ vẫn được lưu trên phiếu và không trừ vào hóa đơn.</p>
          {receipt && !receipt.items.length && !!receipt.suggestedItems?.length && <p className="text-xs text-amber-800">Phiếu cũ thu theo hóa đơn. Vui lòng kiểm tra phân bổ gợi ý trước khi lưu.</p>}
          {receipt && saved.some(item => !rows.some(r => r.key === item.key && Number(r.amount) > 0)) &&
            <p className="text-xs text-amber-800">Khi đổi phân bổ, hóa đơn cũ vẫn được giữ. Dòng không được phân bổ sẽ không tính vào phiếu này.</p>}
          {rows.some(r => byKey.has(r.key) && limit(byKey.get(r.key)!) === 0) &&
            <p className="text-xs text-teal-800">Dòng còn nợ 0 ₫ sẽ không thu thêm. Nếu bệnh nhân thực hiện lại, hãy chọn dịch vụ mới.</p>}
          {rows.map((row, index) => {
            const line = byKey.get(row.key);
            const prior = original.get(row.key);
            const replace = (value: Row) => rows.map((r, i) => i === index ? value : r);
            const category = row.category ?? (line ? categoryOf(line) : "");
            const matches = (option: Choice) => !category || categoryOf(option) === category;
            const existing = choices.filter(matches);
            const available = catalog.filter(matches);
            function renderOption(option: Choice) {
              const amount = balance(option);
              const name = original.has(option.key) ? option.description : serviceById.get(option.serviceId ?? "")?.name ?? option.description;
              return <option key={option.key} value={option.key} disabled={rows.some(other => other !== row && other.key === option.key)}>
                {name}{option.tooth && " · Răng " + option.tooth} · {formatVND(amount)}
                {!option.key.startsWith("service:") && " · " + option.group}
              </option>;
            }
            return (
              <div key={index} className="grid min-w-0 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-[1.5fr_1.35fr_2fr_1fr_1.1fr_1fr_auto] lg:items-start">
                <label className={label}>Y bác sĩ
                  <select className={field} aria-label="Y bác sĩ" value={row.doctorId} required={appliedRows.includes(row) && (!prior || !!prior.doctorId)}
                    onChange={e => setRows(replace({ ...row, doctorId: e.target.value }))}>
                    <option value="">Chọn bác sĩ</option>
                    {row.doctorId && row.doctorId !== primary && !doctors.some(d => d.id === row.doctorId) &&
                      <option value={row.doctorId}>{prior?.doctorName || "Bác sĩ trên phiếu"}</option>}
                    {primary && <option value={primary}>{patient.primaryDoctorName}</option>}
                    {doctors.filter(d => d.id !== primary).map(d =>
                      <option key={d.id} value={d.id}>{d.doctorName || d.email || d.medicalLicenseNumber}</option>)}
                  </select>
                  {primary && row.doctorId === primary && <span className="text-xs font-normal text-slate-500">Bác sĩ chính</span>}
                </label>
                <label className={label}>Nhóm thủ thuật
                  <select className={field} aria-label="Nhóm thủ thuật" value={category} onChange={e => {
                    const next = e.target.value;
                    if (!line || !next || categoryOf(line) === next) setRows(replace({ ...row, category: next }));
                    else update(replace({ ...makeRow(row.doctorId), note: row.note, category: next }));
                  }}>
                    <option value="">Tất cả nhóm</option>
                    {[...groups].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </label>
                <label className={label}>Thủ thuật điều trị
                  <select className={field} aria-label="Thủ thuật điều trị" value={row.key} required={Number(row.amount) > 0} onChange={e => {
                    const selectedLine = byKey.get(e.target.value);
                    const next = replace({ ...makeRow(row.doctorId, selectedLine), note: row.note, amount: selectedLine ? String(limit(selectedLine)) : "", category: selectedLine ? undefined : category });
                    if (difference > 0) distribute(total, next);
                    else update(next);
                  }}>
                    <option value="">Chọn thủ thuật</option>
                    {existing.length > 0 && <optgroup label="Khoản đã có">{existing.map(renderOption)}</optgroup>}
                    {available.length > 0 && <optgroup label="Dịch vụ mới">{available.map(renderOption)}</optgroup>}
                  </select>
                  {line && <span className="text-xs font-normal text-slate-500">
                    {line.key.startsWith("service:") ? line.description : line.group + " · Đơn giá " + formatVND(line.unitPrice)}
                  </span>}
                </label>
                <div className={label}>{line?.key.startsWith("service:") ? "Đơn giá" : "Còn nợ"}
                  <span className="py-2 tabular-nums text-amber-800">{formatVND(line ? balance(line) : 0)}</span>
                  {prior && line && <span className="text-xs font-normal text-slate-500">Tối đa {formatVND(limit(line))}</span>}
                </div>
                <label className={label}>Tiền thanh toán
                  <input type="number" className={field} value={row.amount} disabled={!line} min="0" step="0.01"
                    max={line ? limit(line) : 0} placeholder="0" onChange={e => update(replace({ ...row, amount: e.target.value }))} /></label>
                <label className={label}>Ghi chú
                  <input className={field} value={row.note} maxLength={500}
                    onChange={e => setRows(replace({ ...row, note: e.target.value }))} /></label>
                <button type="button" aria-label={"Bỏ dòng " + (index + 1)} className="cursor-pointer rounded-lg p-2 text-red-700 hover:bg-red-50 lg:mt-6"
                  onClick={() => update(rows.length === 1 ? [makeRow(primary)] : rows.filter((_, i) => i !== index))}>
                  <Trash2 className="size-4" />
                </button>
              </div>
            );
          })}
          {byKey.size > rows.length && <button type="button" disabled={rows.some(r => !r.key)}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 py-2 font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50"
            onClick={() => setRows([...rows, makeRow(primary)])}><Plus className="size-4" />Thêm thủ thuật</button>}
          {debtOnly && appliedRows.length > 0 && <p className="text-sm text-teal-800">Số tiền thu là 0 ₫. Số tiền còn nợ của dịch vụ sẽ được ghi trên hóa đơn.</p>}
          {issuing.length > 0 && <label key={issuing.map(r => r.key).join(",")} className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            <input type="checkbox" required className="mt-0.5 size-4 shrink-0 accent-teal-700" />
            <span>Tôi xác nhận lập hóa đơn cho {issuing.length} thủ thuật mới hoặc chưa liên kết khi lưu phiếu.</span>
          </label>}
        </fieldset>}
      </form>
    </Drawer>
  );
}
