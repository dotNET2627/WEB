"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { useClinic } from "@/hooks/useClinic";
import { formatDateTime, formatVND } from "@/lib/format";
import { numberToVietnameseWords } from "@/lib/number-to-words";
import { financeService, type Choice, type Receipt } from "@/services/patient-finance";
import type { PatientDetail } from "@/types/patient";
import { PAYMENT_METHOD_LABELS } from "@/types/invoice";

interface ReceiptPrintModalProps {
  receipt: Receipt;
  patient: Pick<PatientDetail, "id" | "fullName" | "patientCode">;
  lines: Choice[];
  clinicId?: string | null;
  onClose: () => void;
  defaultFormat?: "a6" | "a4";
}

function methodLabel(method: string) {
  return PAYMENT_METHOD_LABELS[method as keyof typeof PAYMENT_METHOD_LABELS] ?? method;
}

function receiptCode(id: string) {
  return "PT-" + id.slice(0, 8).toUpperCase();
}

export function ReceiptPrintModal({
  receipt,
  patient,
  lines,
  clinicId,
  onClose,
  defaultFormat = "a6",
}: ReceiptPrintModalProps) {
  const [format, setFormat] = useState<"a6" | "a4">(defaultFormat);
  const clinic = useClinic(clinicId);
  const [proofUrl, setProofUrl] = useState("");
  const code = receiptCode(receipt.id);
  const lineByKey = new Map(lines.map((line) => [line.key, line]));
  const items = receipt.items.map((item, index) => {
    const line = lineByKey.get(item.key);
    return {
      key: `${item.key}:${index}`,
      description: line?.description ?? "Thủ thuật",
      tooth: line?.tooth,
      doctor: item.doctorName || line?.doctor || null,
      amount: item.amount,
      note: item.note,
    };
  });
  const allocated = receipt.items.reduce((sum, item) => sum + item.amount, 0);
  const unallocated = receipt.unallocatedAmount ?? Math.max(0, Math.round((receipt.amount - allocated) * 100) / 100);

  useEffect(() => {
    if (!receipt.hasImage) return;
    let active = true;
    let url = "";
    financeService.image(patient.id, receipt.id).then((blob) => {
      const next = URL.createObjectURL(blob);
      if (!active) {
        URL.revokeObjectURL(next);
        return;
      }
      url = next;
      setProofUrl(next);
    }).catch(() => {});
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [patient.id, receipt.id, receipt.hasImage]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handlePrint = () => {
    window.print();
  };

  const content = (
    <div role="dialog" aria-modal="true" aria-label={`In phiếu thu ${code}`}
      className="print-modal-root fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto overscroll-contain">
      <style jsx global>{`
        @page {
          size: ${format === "a4" ? "A4" : "105mm 148mm"};
          margin: ${format === "a4" ? "10mm" : "4mm"};
        }
        @media print {
          html,
          body {
            margin: 0 !important;
            padding: 0 !important;
            background: #fff !important;
          }
          body > *:not(.print-modal-root) {
            display: none !important;
          }
          .print-modal-root {
            position: static !important;
            display: block !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #fff !important;
          }
          .print-modal-root .print-panel {
            display: block !important;
            max-width: none !important;
            max-height: none !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            overflow: visible !important;
          }
          .print-modal-root .print-preview {
            display: block !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #fff !important;
          }
          .print-modal-root #printable-area {
            width: 100% !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            overflow: visible !important;
          }
        }
      `}</style>

      <div className="print-panel w-full max-w-4xl rounded-2xl bg-white shadow-2xl flex flex-col my-auto max-h-[95vh] overflow-hidden print:m-0 print:p-0 print:border-none print:shadow-none print:max-w-none print:max-h-none print:overflow-visible">
        {/* Modal Controls - Hidden during print */}
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 px-6 py-3.5 print:hidden">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-bold text-gray-900">
              In phiếu thu: {code}
            </h2>

            {/* Format toggle tabs */}
            <div className="flex rounded-lg border border-gray-200 bg-white p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setFormat("a6")}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  format === "a6"
                    ? "bg-brand text-white shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                🧾 Khổ A6 (105 × 148mm)
              </button>
              <button
                type="button"
                onClick={() => setFormat("a4")}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  format === "a4"
                    ? "bg-brand text-white shadow-xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                📄 Khổ A4 (Có chữ ký)
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-white hover:bg-brand-hover shadow-xs transition-colors"
            >
              <span>🖨️</span> In ngay
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cửa sổ in phiếu thu"
              className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
            >
              ✕
            </button>
          </div>
        </div>

        {format === "a6" && (
          <p className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-[11px] text-amber-900 print:hidden">
            Hộp thoại in có thể mặc định khổ khác. Chọn khổ giấy A6 trong hộp thoại để in đúng khổ.
          </p>
        )}

        {/* Printable Preview Container */}
        <div className="print-preview overflow-y-auto flex-1 p-6 bg-gray-100/70 flex justify-center print:block print:overflow-visible print:bg-white print:p-0">
          <div id="printable-area" className="bg-white shadow-lg rounded-xl overflow-hidden print:shadow-none print:rounded-none">
            {format === "a6" ? (
              <div
                id="a6-receipt-voucher"
                className="w-[105mm] max-w-[105mm] min-h-[148mm] bg-white p-4 font-mono text-xs text-black leading-tight mx-auto print:w-full print:max-w-none print:min-h-0 print:p-0"
                style={{ color: "#000", fontFamily: "'Courier New', Courier, monospace" }}
              >
                {/* Clinic Header */}
                <div className="text-center pb-2 border-b border-dashed border-black">
                  <h2 className="text-sm font-black uppercase tracking-wider">
                    {clinic?.name || "PHÒNG KHÁM NHA KHOA"}
                  </h2>
                  {clinic?.address && <p className="text-[10px] mt-0.5">{clinic.address}</p>}
                  {clinic?.phoneNumber && <p className="text-[10px]">Hotline: {clinic.phoneNumber}</p>}
                </div>

                {/* Title */}
                <div className="text-center py-2 border-b border-dashed border-black">
                  <h1 className="text-sm font-black uppercase">PHIẾU THU TIỀN DỊCH VỤ</h1>
                  <p className="text-[10px] mt-0.5">Số phiếu: {code}</p>
                  <p className="text-[10px]">Ngày thu: {formatDateTime(receipt.paidAt)}</p>
                </div>

                {/* Receipt Info */}
                <div className="py-2 border-b border-dashed border-black space-y-0.5 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <span>Bệnh nhân:</span>
                    <span className="text-right font-bold">{patient.fullName}</span>
                  </div>
                  {patient.patientCode && (
                    <div className="flex justify-between gap-2">
                      <span>Mã bệnh nhân:</span>
                      <span>{patient.patientCode}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <span>Người thu:</span>
                    <span>{receipt.collector || "—"}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Nguồn thu:</span>
                    <span>{receipt.source || "—"}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Hình thức:</span>
                    <span>{methodLabel(receipt.method)}</span>
                  </div>
                </div>

                {/* Allocation lines */}
                {items.length > 0 && (
                  <div className="py-2 border-b border-dashed border-black text-[10px]">
                    <p className="font-bold uppercase mb-1">Phân bổ thanh toán</p>
                    <div className="space-y-1.5">
                      {items.map((item) => (
                        <div key={item.key}>
                          <div className="flex justify-between gap-2">
                            <span className="font-bold">
                              {item.description}{item.tooth ? ` · Răng ${item.tooth}` : ""}
                            </span>
                            <span className="whitespace-nowrap font-bold">{formatVND(item.amount)}</span>
                          </div>
                          {item.doctor && <p className="text-[9px]">Bác sĩ: {item.doctor}</p>}
                          {item.note && <p className="text-[9px] italic">Ghi chú: {item.note}</p>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Totals */}
                <div className="py-2 border-b border-dashed border-black space-y-1 text-[11px]">
                  {items.length > 0 && (
                    <div className="flex justify-between">
                      <span>Đã phân bổ:</span>
                      <span>{formatVND(allocated)}</span>
                    </div>
                  )}
                  {unallocated > 0 && (
                    <div className="flex justify-between">
                      <span>Chưa phân bổ:</span>
                      <span>{formatVND(unallocated)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-xs font-black pt-1 border-t border-black">
                    <span>TỔNG CỘNG:</span>
                    <span>{formatVND(receipt.amount)}</span>
                  </div>
                </div>

                {receipt.note && (
                  <div className="py-2 border-b border-dashed border-black text-[10px]">
                    <span className="font-bold">Nội dung thu:</span> {receipt.note}
                  </div>
                )}

                {proofUrl && (
                  <div className="py-2 border-b border-dashed border-black">
                    <p className="text-[10px] font-bold mb-1">Ảnh chứng từ:</p>
                    <Image unoptimized src={proofUrl} alt="Ảnh chứng từ" width={720} height={480}
                      className="mx-auto h-auto max-h-44 w-auto max-w-full object-contain" />
                  </div>
                )}

                {/* Signatures */}
                <div className="text-center pt-3 space-y-1 text-[10px]">
                  <div className="grid grid-cols-2 gap-2 mb-2">
                    <div>
                      <p className="font-bold">Người nộp tiền</p>
                      <p className="italic text-[9px]">(Ký, ghi rõ họ tên)</p>
                      <div className="h-10" />
                    </div>
                    <div>
                      <p className="font-bold">Người thu tiền</p>
                      <p className="italic text-[9px]">(Ký, ghi rõ họ tên)</p>
                      <div className="h-10" />
                      {receipt.collector && <p>{receipt.collector}</p>}
                    </div>
                  </div>
                  <p className="font-bold">Cảm ơn Quý khách & Chúc Quý khách có nụ cười rạng rỡ!</p>
                  <p className="italic text-[9px] text-gray-700">
                    Quý khách vui lòng kiểm tra kỹ phiếu thu trước khi rời quầy.
                  </p>
                </div>
              </div>
            ) : (
              <div
                id="a4-receipt-print"
                className="w-[210mm] min-h-[297mm] bg-white p-10 font-sans text-gray-900 leading-normal mx-auto shadow-xs print:w-full print:min-h-0 print:p-0 print:shadow-none"
                style={{ color: "#111" }}
              >
                {/* Header */}
                <div className="grid grid-cols-12 gap-4 pb-4 border-b-2 border-gray-900">
                  <div className="col-span-7">
                    <h2 className="text-base font-black uppercase text-blue-900 tracking-wider">
                      {clinic?.name || "PHÒNG KHÁM NHA KHOA"}
                    </h2>
                    {clinic?.address && (
                      <p className="text-xs text-gray-700 mt-1">
                        <span className="font-semibold">Địa chỉ:</span> {clinic.address}
                      </p>
                    )}
                    {clinic?.phoneNumber && (
                      <p className="text-xs text-gray-700">
                        <span className="font-semibold">Hotline:</span> {clinic.phoneNumber}
                      </p>
                    )}
                  </div>
                  <div className="col-span-5 text-center">
                    <p className="text-xs font-bold uppercase tracking-wider">
                      CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
                    </p>
                    <p className="text-xs font-semibold underline underline-offset-4 mt-0.5">
                      Độc lập - Tự do - Hạnh phúc
                    </p>
                    <p className="text-[11px] text-gray-500 italic mt-2">
                      {formatDateTime(receipt.paidAt)}
                    </p>
                  </div>
                </div>

                {/* Title */}
                <div className="text-center my-6 space-y-1">
                  <h1 className="text-xl font-black uppercase tracking-wide text-gray-900">
                    PHIẾU THU TIỀN DỊCH VỤ
                  </h1>
                  <p className="text-xs text-gray-500 font-mono">
                    Số phiếu: <span className="font-bold text-gray-800">{code}</span>
                  </p>
                </div>

                {/* Receipt Info */}
                <div className="rounded-xl border border-gray-300 p-4 mb-6 bg-gray-50/50 text-xs grid grid-cols-12 gap-3">
                  <div className="col-span-7">
                    <span className="text-gray-500">Họ và tên bệnh nhân:</span>{" "}
                    <span className="font-bold text-sm text-gray-900 uppercase">{patient.fullName}</span>
                  </div>
                  {patient.patientCode && (
                    <div className="col-span-5 text-right">
                      <span className="text-gray-500">Mã bệnh nhân:</span>{" "}
                      <span className="font-mono font-bold text-gray-900">{patient.patientCode}</span>
                    </div>
                  )}
                  <div className="col-span-4">
                    <span className="text-gray-500">Người thu:</span>{" "}
                    <span className="font-medium text-gray-800">{receipt.collector || "—"}</span>
                  </div>
                  <div className="col-span-4">
                    <span className="text-gray-500">Nguồn thu:</span>{" "}
                    <span className="font-medium text-gray-800">{receipt.source || "—"}</span>
                  </div>
                  <div className="col-span-4 text-right">
                    <span className="text-gray-500">Hình thức:</span>{" "}
                    <span className="font-medium text-gray-800">{methodLabel(receipt.method)}</span>
                  </div>
                  {receipt.note && (
                    <div className="col-span-12 pt-1 border-t border-gray-200">
                      <span className="text-gray-500">Nội dung thu:</span>{" "}
                      <span className="italic text-gray-800">{receipt.note}</span>
                    </div>
                  )}
                </div>

                {/* Allocation Table */}
                <div className="mb-6">
                  <table className="w-full text-xs border-collapse border border-gray-300">
                    <thead className="bg-gray-100 text-gray-800 font-bold">
                      <tr>
                        <th className="border border-gray-300 px-3 py-2 text-center w-10">STT</th>
                        <th className="border border-gray-300 px-3 py-2 text-left">Thủ thuật / Dịch vụ</th>
                        <th className="border border-gray-300 px-3 py-2 text-left w-40">Bác sĩ</th>
                        <th className="border border-gray-300 px-3 py-2 text-left w-40">Ghi chú</th>
                        <th className="border border-gray-300 px-3 py-2 text-right w-28">Số tiền</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.length > 0 ? items.map((item, index) => (
                        <tr key={item.key}>
                          <td className="border border-gray-300 px-3 py-2 text-center">{index + 1}</td>
                          <td className="border border-gray-300 px-3 py-2 font-medium text-gray-900">
                            {item.description}{item.tooth ? ` · Răng ${item.tooth}` : ""}
                          </td>
                          <td className="border border-gray-300 px-3 py-2 text-gray-600">{item.doctor || "—"}</td>
                          <td className="border border-gray-300 px-3 py-2 text-gray-600 break-words">{item.note || "—"}</td>
                          <td className="border border-gray-300 px-3 py-2 text-right font-bold text-gray-900 whitespace-nowrap">
                            {formatVND(item.amount)}
                          </td>
                        </tr>
                      )) : (
                        <tr>
                          <td colSpan={5} className="border border-gray-300 px-3 py-3 text-center text-gray-600 italic">
                            Phiếu thu chưa phân bổ vào thủ thuật/hóa đơn nào.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Summary */}
                <div className="flex justify-end mb-4">
                  <div className="w-80 space-y-1.5 text-xs">
                    {items.length > 0 && (
                      <div className="flex justify-between py-1 border-b border-gray-200">
                        <span className="text-gray-600">Đã phân bổ:</span>
                        <span className="font-semibold text-gray-900">{formatVND(allocated)}</span>
                      </div>
                    )}
                    {unallocated > 0 && (
                      <div className="flex justify-between py-1 border-b border-gray-200 text-amber-800">
                        <span>Chưa phân bổ:</span>
                        <span className="font-semibold">{formatVND(unallocated)}</span>
                      </div>
                    )}
                    <div className="flex justify-between py-1.5 border-b-2 border-gray-900 text-sm font-black text-gray-900">
                      <span>TỔNG TIỀN THU:</span>
                      <span className="text-blue-900">{formatVND(receipt.amount)}</span>
                    </div>
                  </div>
                </div>

                {/* Amount in words */}
                <div className="rounded-lg border border-gray-300 p-3 mb-6 bg-gray-50 text-xs">
                  <span className="font-semibold text-gray-700">Số tiền bằng chữ:</span>{" "}
                  <span className="font-bold italic text-blue-950">
                    {numberToVietnameseWords(receipt.amount)}
                  </span>
                </div>

                {proofUrl && (
                  <div className="mb-8">
                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-gray-600 mb-2">
                      Ảnh chứng từ
                    </h4>
                    <Image unoptimized src={proofUrl} alt="Ảnh chứng từ" width={720} height={480}
                      className="h-auto max-h-72 w-auto max-w-full rounded-lg border border-gray-200 object-contain" />
                  </div>
                )}

                {/* Signatures */}
                <div className="pt-4 border-t border-gray-300 text-xs">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="font-bold uppercase text-gray-900">Người nộp tiền</p>
                      <p className="text-[10px] text-gray-500 italic">(Ký, ghi rõ họ tên)</p>
                      <div className="h-20" />
                      <p className="font-semibold text-gray-800">{patient.fullName}</p>
                    </div>
                    <div>
                      <p className="font-bold uppercase text-gray-900">Người thu tiền</p>
                      <p className="text-[10px] text-gray-500 italic">(Ký, ghi rõ họ tên)</p>
                      <div className="h-20" />
                      <p className="font-semibold text-gray-800">{receipt.collector || "Thu ngân"}</p>
                    </div>
                    <div>
                      <p className="font-bold uppercase text-gray-900">Kế toán viện phí</p>
                      <p className="text-[10px] text-gray-500 italic">(Ký, ghi rõ họ tên)</p>
                      <div className="h-20" />
                      <p className="font-semibold text-gray-800">Kế toán trưởng</p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document === "undefined" ? null : createPortal(content, document.body);
}
