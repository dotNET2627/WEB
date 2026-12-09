"use client";

import React, { useEffect, useRef, useState } from "react";
import { Eraser, PenTool, Save, X } from "lucide-react";

interface SignaturePadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (payload: {
    patientSignatureBase64?: string | null;
    doctorSignatureBase64?: string | null;
    consentNotes?: string | null;
  }) => Promise<void>;
  initialPatientSignature?: string | null;
  initialDoctorSignature?: string | null;
  initialConsentNotes?: string | null;
  planName: string;
}

export function SignaturePadModal({
  isOpen,
  onClose,
  onSave,
  initialPatientSignature,
  initialDoctorSignature,
  initialConsentNotes,
  planName,
}: SignaturePadModalProps) {
  const [activeTab, setActiveTab] = useState<"patient" | "doctor">("patient");
  const [patientSig, setPatientSig] = useState<string | null>(initialPatientSignature ?? null);
  const [doctorSig, setDoctorSig] = useState<string | null>(initialDoctorSignature ?? null);
  const [consentNotes, setConsentNotes] = useState<string>(initialConsentNotes ?? "");
  const [isSaving, setIsSaving] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      setPatientSig(initialPatientSignature ?? null);
      setDoctorSig(initialDoctorSignature ?? null);
      setConsentNotes(initialConsentNotes ?? "");
    }
  }, [isOpen, initialPatientSignature, initialDoctorSignature, initialConsentNotes]);

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#0F172A";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const currentSig = activeTab === "patient" ? patientSig : doctorSig;
    if (currentSig) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = currentSig;
    }
  }, [isOpen, activeTab, patientSig, doctorSig]);

  if (!isOpen) return null;

  const getCoordinates = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const { x, y } = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { x, y } = getCoordinates(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    if (activeTab === "patient") {
      setPatientSig(dataUrl);
    } else {
      setDoctorSig(dataUrl);
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (activeTab === "patient") {
      setPatientSig(null);
    } else {
      setDoctorSig(null);
    }
  };

  const handleSubmit = async () => {
    if (!patientSig && !doctorSig) return;
    setIsSaving(true);
    try {
      await onSave({
        patientSignatureBase64: patientSig,
        doctorSignatureBase64: doctorSig,
        consentNotes: consentNotes.trim() || null,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 bg-teal-700 text-white">
          <div className="flex items-center gap-2">
            <PenTool className="h-5 w-5" />
            <div>
              <h3 className="text-base font-semibold">Ký cam kết phác đồ điều trị</h3>
              <p className="text-xs text-teal-100 truncate max-w-md">{planName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-teal-100 hover:bg-teal-600 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex gap-2 border-b border-slate-200">
            <button
              type="button"
              onClick={() => setActiveTab("patient")}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition ${
                activeTab === "patient"
                  ? "border-teal-600 text-teal-700"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              Chữ ký Bệnh nhân {patientSig ? "✓" : ""}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("doctor")}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition ${
                activeTab === "doctor"
                  ? "border-teal-600 text-teal-700"
                  : "border-transparent text-slate-500 hover:text-slate-700"
              }`}
            >
              Chữ ký Bác sĩ {doctorSig ? "✓" : ""}
            </button>
          </div>

          <div className="relative rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 overflow-hidden">
            <canvas
              ref={canvasRef}
              width={520}
              height={200}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="w-full h-48 touch-none cursor-crosshair bg-white"
            />
            <button
              type="button"
              onClick={handleClear}
              className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-lg bg-white/90 px-2.5 py-1.5 text-xs font-medium text-slate-600 shadow-xs border border-slate-200 hover:bg-slate-100"
            >
              <Eraser className="h-3.5 w-3.5" />
              Xóa nét
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Ghi chú cam kết (tùy chọn)
            </label>
            <input
              type="text"
              value={consentNotes}
              onChange={(e) => setConsentNotes(e.target.value)}
              placeholder="Ví dụ: Bệnh nhân đã hiểu rõ về thời gian và chi phí..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={isSaving || (!patientSig && !doctorSig)}
            onClick={handleSubmit}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {isSaving ? "Đang lưu..." : "Lưu chữ ký"}
          </button>
        </div>
      </div>
    </div>
  );
}
