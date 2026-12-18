"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { InvoiceDto } from "@/types/invoice";
import { useClinic } from "@/hooks/useClinic";
import { A6Receipt } from "./A6Receipt";
import { A4InvoicePrint } from "./A4InvoicePrint";

interface InvoicePrintModalProps {
  invoice: InvoiceDto;
  onClose: () => void;
  defaultFormat?: "a6" | "a4";
}

export function InvoicePrintModal({
  invoice,
  onClose,
  defaultFormat = "a6",
}: InvoicePrintModalProps) {
  const [format, setFormat] = useState<"a6" | "a4">(defaultFormat);
  const clinic = useClinic(invoice.clinicId);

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
    <div role="dialog" aria-modal="true" aria-label={`In hóa đơn ${invoice.invoiceNumber}`}
      className="print-modal-root fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto overscroll-contain">
      {/* Print Specific CSS */}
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
              In hóa đơn & Phiếu thu: {invoice.invoiceNumber}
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
              aria-label="Đóng cửa sổ in hóa đơn"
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
              <A6Receipt
                invoice={invoice}
                clinicName={clinic?.name}
                clinicAddress={clinic?.address}
                clinicPhone={clinic?.phoneNumber}
              />
            ) : (
              <A4InvoicePrint
                invoice={invoice}
                clinicName={clinic?.name}
                clinicAddress={clinic?.address}
                clinicPhone={clinic?.phoneNumber}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document === "undefined" ? null : createPortal(content, document.body);
}
