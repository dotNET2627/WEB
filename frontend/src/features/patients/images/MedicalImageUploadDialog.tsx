"use client";

import React, { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { Upload } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { patientService } from "@/services/patient-service";
import { useToast } from "@/components/ui/toast";
import { IMAGE_TYPES, type MedicalImage, type MedicalImageType } from "@/types/patient";

const isDicomFile = (name: string) => /\.(dcm|dicom)$/i.test(name);

interface UploadProps {
  patientId: string;
  description?: string;
  initialDate?: string;
  initialType?: MedicalImageType | null;
  onClose: () => void;
  onUploaded?: (image: MedicalImage) => void;
}

export function MedicalImageUploadDialog({
  patientId, description, initialDate, initialType, onClose, onUploaded,
}: UploadProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadType, setUploadType] = useState<MedicalImageType>(initialType ?? "xray");
  const [uploadTooth, setUploadTooth] = useState<string>("");
  const [uploadRole, setUploadRole] = useState<"before" | "after" | "regular">("regular");
  const [uploadDate, setUploadDate] = useState(initialDate ?? "");
  const [uploadNotes, setUploadNotes] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPreview, setUploadPreview] = useState("");
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    if (uploadPreview) return () => URL.revokeObjectURL(uploadPreview);
  }, [uploadPreview]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    e.target.value = "";
    const dicom = isDicomFile(file.name);
    if (!dicom && !["image/jpeg", "image/png"].includes(file.type)) {
      showToast("Vui lòng chọn phim DICOM hoặc ảnh PNG, JPEG.", "error");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast("Dung lượng ảnh tối đa 15 MB.", "error");
      return;
    }

    setUploadPreview(dicom ? "" : URL.createObjectURL(file));
    setUploadFile(dicom ? new File([file], file.name, { type: "application/dicom", lastModified: file.lastModified }) : file);
    if (!uploadTitle) setUploadTitle(file.name.replace(/\.[^/.]+$/, ""));
  };

  // Submit upload image
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploading) return;
    if (!uploadFile) {
      showToast("Vui lòng chọn tệp hình ảnh để tải lên.", "error");
      return;
    }

    setIsUploading(true);
    try {
      const form = new FormData();
      form.append("file", uploadFile);
      form.append("title", uploadTitle.trim());
      form.append("type", uploadType);
      form.append("comparisonRole", uploadRole);
      if (uploadTooth) form.append("toothNumber", uploadTooth);
      if (uploadDate) form.append("capturedAt", `${uploadDate}T00:00:00+07:00`);
      if (uploadNotes.trim()) form.append("notes", uploadNotes.trim());
      const newImg = await patientService.uploadMedicalImage(patientId, form);
      onUploaded?.(newImg);
      showToast("Đã thêm hình ảnh vào hồ sơ bệnh nhân.", "success");
      onClose();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Lỗi khi tải lên hình ảnh y tế.", "error");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <Drawer isOpen title="Thêm hình ảnh" description={description}
      onClose={() => { if (!isUploading) onClose(); }}
      footer={<>
        <button type="button" className="ui-button" disabled={isUploading} onClick={onClose}>Đóng</button>
        <button type="submit" form="medical-image-upload" disabled={isUploading || !uploadFile || !uploadTitle.trim()}
          className="ui-button-primary">
          {isUploading ? "Đang tải lên..." : "Lưu hình ảnh"}
        </button>
      </>}>
      <form id="medical-image-upload" onSubmit={handleUploadSubmit} className="space-y-4">
        {/* File picker */}
        <div>
          <label htmlFor="upload-img-file" className="block text-[var(--text-sm)] font-semibold text-[var(--color-text)] mb-1">
            Tệp hình ảnh (bắt buộc)
          </label>
          <input
            id="upload-img-file"
            type="file"
            ref={fileInputRef}
            accept="image/jpeg,image/png,application/dicom,.jpg,.jpeg,.png,.dcm,.dicom"
            onChange={handleFileChange}
            className="hidden"
          />

          {uploadFile && isDicomFile(uploadFile.name) ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] border border-[var(--color-border)] p-3 text-sm">
              <span className="break-all">{uploadFile.name}</span>
              <button type="button" onClick={() => fileInputRef.current?.click()} className="text-[var(--color-primary)] underline">
                Đổi tệp khác
              </button>
            </div>
          ) : uploadPreview ? (
            <div className="relative aspect-video bg-slate-900 rounded-[var(--radius)] overflow-hidden border border-slate-300">
              <Image
                src={uploadPreview}
                alt="Xem trước phim chụp"
                fill
                unoptimized
                className="w-full h-full object-contain"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute bottom-2 right-2 px-2.5 py-1 rounded-[var(--radius)] bg-slate-900/80 text-white text-[12px] font-medium"
              >
                Đổi tệp khác
              </button>
            </div>
          ) : (
            <button type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center p-6 border-2 border-dashed border-[var(--color-border-input)] rounded-[var(--radius)] hover:bg-[var(--color-bg)] cursor-pointer transition text-center"
            >
              <Upload className="w-8 h-8 text-[var(--color-text-muted)] mb-2" />
              <span className="text-[var(--text-sm)] font-medium text-[var(--color-text)]">
                Bấm vào đây để chọn tệp ảnh từ máy
              </span>
              <span className="text-[var(--text-xs)] text-[var(--color-text-muted)] mt-1">
                Hỗ trợ DICOM, PNG và JPEG (tối đa 15 MB)
              </span>
            </button>
          )}
        </div>

        {/* Title */}
        <div>
          <label htmlFor="upload-img-title" className="block text-[var(--text-sm)] font-semibold text-[var(--color-text)] mb-1">
            Tiêu đề hình ảnh (bắt buộc)
          </label>
          <input
            id="upload-img-title"
            type="text"
            required
            value={uploadTitle}
            onChange={(e) => setUploadTitle(e.target.value)}
            placeholder="Ví dụ: Phim toàn cảnh kiểm tra khớp cắn..."
            className="w-full px-3 py-2 text-[var(--text-sm)] border border-[var(--color-border-input)] rounded-[var(--radius)] bg-[var(--color-surface)] text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-focus)]"
          />
        </div>

        {/* Type & Tooth */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="upload-img-type" className="block text-[var(--text-sm)] font-semibold text-[var(--color-text)] mb-1">
              Loại hình ảnh
            </label>
            <select
              id="upload-img-type"
              value={uploadType}
              onChange={(e) => setUploadType(e.target.value as MedicalImageType)}
              className="w-full px-3 py-2 text-[var(--text-sm)] border border-[var(--color-border-input)] rounded-[var(--radius)] bg-[var(--color-surface)] text-[var(--color-text)] cursor-pointer"
            >
              {IMAGE_TYPES.map((t) => (
                <option key={t.type} value={t.type}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="upload-img-tooth" className="block text-[var(--text-sm)] font-semibold text-[var(--color-text)] mb-1">
              Răng liên quan (tùy chọn)
            </label>
            <input
              id="upload-img-tooth"
              type="number"
              min="11"
              max="85"
              value={uploadTooth}
              onChange={(e) => setUploadTooth(e.target.value)}
              placeholder="ví dụ: 16"
              className="w-full px-3 py-2 text-[var(--text-sm)] border border-[var(--color-border-input)] rounded-[var(--radius)] bg-[var(--color-surface)] text-[var(--color-text)] tabular-nums"
            />
          </div>
        </div>

        {/* Comparison Role & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="upload-img-role" className="block text-[var(--text-sm)] font-semibold text-[var(--color-text)] mb-1">
              Mục đích so sánh
            </label>
            <select
              id="upload-img-role"
              value={uploadRole}
              onChange={(e) => setUploadRole(e.target.value as "before" | "after" | "regular")}
              className="w-full px-3 py-2 text-[var(--text-sm)] border border-[var(--color-border-input)] rounded-[var(--radius)] bg-[var(--color-surface)] text-[var(--color-text)] cursor-pointer"
            >
              <option value="regular">Thường quy / Định kỳ</option>
              <option value="before">Trước can thiệp (Before)</option>
              <option value="after">Sau can thiệp (After)</option>
            </select>
          </div>

          <div>
            <label htmlFor="upload-img-date" className="block text-[var(--text-sm)] font-semibold text-[var(--color-text)] mb-1">
              Ngày chụp
            </label>
            <input
              id="upload-img-date"
              type="date"
              value={uploadDate}
              onChange={(e) => setUploadDate(e.target.value)}
              className="w-full px-3 py-2 text-[var(--text-sm)] border border-[var(--color-border-input)] rounded-[var(--radius)] bg-[var(--color-surface)] text-[var(--color-text)] tabular-nums"
            />
          </div>
        </div>

        {/* Clinical Notes */}
        <div>
          <label htmlFor="upload-img-notes" className="block text-[var(--text-sm)] font-semibold text-[var(--color-text)] mb-1">
            Ghi chú chẩn đoán hình ảnh
          </label>
          <textarea
            id="upload-img-notes"
            rows={2}
            value={uploadNotes}
            onChange={(e) => setUploadNotes(e.target.value)}
            placeholder="Ghi nhận tiêu xương, u nang quanh chóp hoặc hướng răng mọc..."
            className="w-full px-3 py-2 text-[var(--text-sm)] border border-[var(--color-border-input)] rounded-[var(--radius)] bg-[var(--color-surface)] text-[var(--color-text)]"
          />
        </div>
      </form>
    </Drawer>
  );
}
