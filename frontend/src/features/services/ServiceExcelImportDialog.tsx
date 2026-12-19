"use client";

import { useRef, useState, type DragEvent, type FormEvent } from "react";
import { AlertTriangle, Download, FileSpreadsheet, Loader2, Upload, X } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { dentalServiceApi } from "@/services/dental-service";
import type { ServiceImportResult } from "@/types/service";

const MAX_BYTES = 5 * 1024 * 1024;
const button = "rounded-[var(--radius)] border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const primary = "rounded-[var(--radius)] bg-teal-800 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-900 disabled:opacity-50";

function sizeLabel(bytes: number) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ServiceExcelImportDialog({
  onClose,
  onImported
}: {
  onClose: () => void;
  onImported: (result: ServiceImportResult) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ServiceImportResult | null>(null);

  function chooseFile(next: File | undefined | null) {
    setError("");
    setResult(null);
    if (!next) return;
    if (!next.name.toLowerCase().endsWith(".xlsx")) {
      setFile(null);
      setError("Chỉ chấp nhận tệp định dạng .xlsx.");
      return;
    }
    if (next.size <= 0) {
      setFile(null);
      setError("Tệp rỗng hoặc không hợp lệ.");
      return;
    }
    if (next.size > MAX_BYTES) {
      setFile(null);
      setError("Tệp vượt quá dung lượng tối đa 5 MB.");
      return;
    }
    setFile(next);
  }

  function drop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    chooseFile(event.dataTransfer.files?.[0]);
  }

  async function downloadTemplate() {
    if (downloading) return;
    setDownloading(true);
    setError("");
    try {
      saveBlob(await dentalServiceApi.downloadServicesTemplate(), "mau-danh-sach-dich-vu-nha-khoa.xlsx");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được file mẫu.");
    } finally {
      setDownloading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      const imported = await dentalServiceApi.importServicesExcel(file);
      setResult(imported);
      onImported(imported);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không nhập được danh sách dịch vụ.");
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setFile(null);
    setResult(null);
    setError("");
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <Drawer
      isOpen
      width="wide"
      title="Nhập danh sách dịch vụ từ Excel"
      description="Tải file mẫu, sửa danh sách dịch vụ và nhập lại. Hệ thống chỉ ghi khi toàn bộ dữ liệu hợp lệ."
      onClose={() => { if (!busy) onClose(); }}
      footer={
        result ? (
          <>
            <button type="button" className={button + " whitespace-nowrap"} onClick={reset}>Nhập file khác</button>
            <button type="button" className={primary + " whitespace-nowrap"} onClick={onClose}>Đóng</button>
          </>
        ) : (
          <>
            <button type="button" className={button + " whitespace-nowrap"} disabled={busy} onClick={onClose}>Hủy</button>
            <button type="submit" form="service-import-form" className={primary + " inline-flex items-center gap-2 whitespace-nowrap"} disabled={!file || busy}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {busy ? "Đang nhập…" : "Nhập dịch vụ"}
            </button>
          </>
        )
      }
    >
      <form id="service-import-form" className="space-y-4" onSubmit={submit}>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <FileSpreadsheet className="mt-0.5 size-5 shrink-0 text-teal-700" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold text-slate-900">File mẫu có sẵn danh sách dịch vụ nha khoa</p>
                <p className="mt-0.5 text-xs text-slate-600">Mã dịch vụ là khóa cập nhật: mã đã có sẽ cập nhật, mã mới sẽ tạo mới. Nhóm chưa tồn tại sẽ được tạo tự động.</p>
              </div>
            </div>
            <button type="button" className={button + " inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap"} disabled={downloading} onClick={() => void downloadTemplate()}>
              {downloading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
              Tải file mẫu
            </button>
          </div>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-xs text-slate-600">
            <li>Mở file mẫu bằng Excel hoặc LibreOffice Calc; giữ nguyên tên cột.</li>
            <li>Sửa/thêm dòng từ dòng 5 (Mã dịch vụ, Tên dịch vụ bắt buộc; Đơn giá là số không âm).</li>
            <li>Trạng thái nhận <strong>Đang áp dụng</strong> hoặc <strong>Tạm ngưng</strong>.</li>
            <li>Lưu tệp .xlsx (tối đa 5 MB, tối đa 1.000 dòng) rồi chọn tệp bên dưới.</li>
            <li>Nếu còn bất kỳ dòng lỗi nào, hệ thống không ghi dịch vụ nào.</li>
          </ol>
        </div>

        <div>
          <input ref={inputRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only" aria-label="Chọn file Excel" disabled={busy}
            onChange={event => { chooseFile(event.target.files?.[0]); event.target.value = ""; }} />
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={drop}
            className={
              "flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-7 text-center transition focus-visible:outline-2 focus-visible:outline-teal-600 disabled:opacity-50 " +
              (dragging ? "border-teal-600 bg-teal-50" : "border-slate-300 bg-white hover:border-teal-500 hover:bg-teal-50/40")
            }
          >
            <Upload className="size-6 text-teal-700" aria-hidden="true" />
            <span className="text-sm font-semibold text-slate-900">Kéo thả tệp .xlsx vào đây hoặc bấm để chọn</span>
            <span className="text-xs text-slate-600">Dung lượng tối đa 5 MB</span>
          </button>
          {file && (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <FileSpreadsheet className="size-4 shrink-0 text-teal-700" aria-hidden="true" />
                <span className="truncate font-medium text-slate-900" title={file.name}>{file.name}</span>
                <span className="shrink-0 text-xs text-slate-600">{sizeLabel(file.size)}</span>
              </span>
              <button type="button" disabled={busy} className="grid size-8 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-50"
                aria-label="Bỏ tệp đã chọn" onClick={reset}>
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        {result && (
          <div className="space-y-3" aria-live="polite">
            <div className="grid grid-cols-3 gap-2">
              {([
                ["Tổng dòng", result.totalRows],
                ["Đã nhập", result.imported],
                ["Bỏ qua", result.skipped]
              ] as const).map(([label, value]) => (
                <div key={label} className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <p className="text-xs font-medium text-slate-600">{label}</p>
                  <p className={"mt-1 text-xl font-semibold tabular-nums " + (label === "Bỏ qua" && value > 0 ? "text-amber-700" : "text-teal-800")}>
                    {value}
                  </p>
                </div>
              ))}
            </div>
            {result.errors.length > 0 ? (
              <>
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
                  Chưa lưu dòng nào do còn {result.errors.length} dòng lỗi. Sửa lỗi trong tệp rồi nhập lại.
                </p>
                <div className="overflow-hidden rounded-xl border border-amber-200">
                  <p className="border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
                    Chi tiết dòng lỗi ({result.errors.length})
                  </p>
                  <div tabIndex={0} role="region" aria-label="Danh sách lỗi nhập Excel"
                    className="max-h-56 overflow-auto focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-teal-600">
                    <table className="w-full min-w-[28rem] border-collapse text-left text-sm">
                      <thead className="sticky top-0 bg-slate-100 text-xs font-semibold text-slate-700">
                        <tr>
                          <th scope="col" className="w-16 px-3 py-2">Dòng</th>
                          <th scope="col" className="w-32 px-3 py-2">Mã</th>
                          <th scope="col" className="px-3 py-2">Lỗi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.errors.map((issue, index) => (
                          <tr key={`${issue.row}-${index}`} className="border-t border-slate-200 align-top">
                            <td className="px-3 py-2 tabular-nums text-slate-700">{issue.row}</td>
                            <td className="px-3 py-2 break-all font-mono text-xs text-slate-700">{issue.code || "—"}</td>
                            <td className="px-3 py-2 break-words text-slate-800">{issue.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            ) : (
              <p role="status" className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-sm text-teal-900">
                Đã nhập thành công {result.imported} dịch vụ từ Excel.
              </p>
            )}
          </div>
        )}
      </form>
    </Drawer>
  );
}
