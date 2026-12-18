"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import { apiClient } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { patientService } from "@/services/patient-service";
import { useToast } from "@/components/ui/toast";
import { IMAGE_TYPES, type MedicalImage } from "@/types/patient";
import { MedicalImageUploadDialog } from "./MedicalImageUploadDialog";
import { DicomViewer } from "./DicomViewer";
import {
  Upload,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Maximize2,
  X,
  Columns,
  Trash2,
  Calendar,
  Layers,
  SunMedium
} from "lucide-react";

interface MedicalImageGalleryProps {
  patientId: string;
}

const isDicomType = (type: string) => /^application\/(x-)?dicom$/i.test(type);

function MedicalImagePreview({ image, className }: { image: MedicalImage; className: string }) {
  const [preview, setPreview] = useState<{ path: string; src: string | null }>();
  const canPreview = image.contentType.startsWith("image/");

  useEffect(() => {
    if (!canPreview) return;

    const controller = new AbortController();
    let objectUrl: string | undefined;
    apiClient.getBlob(image.url, { signal: controller.signal }).then((blob) => {
      if (!controller.signal.aborted) {
        objectUrl = URL.createObjectURL(blob);
        setPreview({ path: image.url, src: objectUrl });
      }
    }).catch(() => {
      if (!controller.signal.aborted) setPreview({ path: image.url, src: null });
    });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [image.url, canPreview]);

  const current = preview?.path === image.url ? preview : undefined;
  if (current?.src) {
    return <Image src={current.src} alt={image.title} className={className} fill unoptimized />;
  }

  return (
    <span className="absolute inset-0 flex items-center justify-center text-sm text-white">
      {canPreview ? (current ? "Không thể tải ảnh" : "Đang tải ảnh") : "Tệp DICOM"}
    </span>
  );
}

export function MedicalImageGallery({ patientId }: MedicalImageGalleryProps) {
  const { showToast } = useToast();
  const [images, setImages] = useState<MedicalImage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterType, setFilterType] = useState<string>("all");

  // Upload modal state
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  // Lightbox Zoom/Pan modal state
  const [lightboxImage, setLightboxImage] = useState<MedicalImage | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [isInverted, setIsInverted] = useState(false);

  // Comparison mode state (2 images side-by-side)
  const [isComparing, setIsComparing] = useState(false);
  const [beforeImage, setBeforeImage] = useState<MedicalImage | null>(null);
  const [afterImage, setAfterImage] = useState<MedicalImage | null>(null);

  const closeLightboxRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!lightboxImage) return;
    const previous = document.activeElement;
    closeLightboxRef.current?.focus();
    return () => { if (previous instanceof HTMLElement) previous.focus(); };
  }, [lightboxImage]);

  const loadImages = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await patientService.getMedicalImages(patientId);
      setImages(data);
      // Preselect default comparison pair if available
      setBeforeImage(data.find((img) => img.comparisonRole === "before") ?? null);
      setAfterImage(data.find((img) => img.comparisonRole === "after") ?? null);
    } catch {
      showToast("Không thể tải danh sách phim X-quang.", "error");
    } finally {
      setIsLoading(false);
    }
  }, [patientId, showToast]);

  useEffect(() => {
    loadImages();
  }, [loadImages]);

  // Delete image
  const handleDeleteImage = async (imgId: string, title: string) => {
    if (!confirm(`Bạn có chắc chắn muốn xóa ảnh "${title}"?`)) return;
    try {
      await patientService.deleteMedicalImage(patientId, imgId);
      setImages((prev) => prev.filter((img) => img.id !== imgId));
      if (beforeImage?.id === imgId) setBeforeImage(null);
      if (afterImage?.id === imgId) setAfterImage(null);
      showToast("Đã xóa hình ảnh y tế.", "success");
    } catch {
      showToast("Không thể xóa hình ảnh.", "error");
    }
  };

  // Filtered images
  const filteredImages = images.filter((img) => {
    if (filterType === "all") return true;
    if (filterType === "comparison") return img.comparisonRole === "before" || img.comparisonRole === "after";
    return img.type === filterType;
  });

  return (
    <div className="space-y-6">
      {/* Header and Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)]">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-[var(--color-primary)]" />
            <h3 className="text-[18px] font-semibold text-[var(--color-text)]">
              Hình ảnh
            </h3>
            <span className="px-2 py-0.5 rounded-[var(--radius)] bg-[var(--status-neutral-bg)] text-[var(--status-neutral-fg)] text-[var(--text-xs)] font-medium tabular-nums">
              {images.length} ảnh
            </span>
          </div>
          <p className="mt-1 text-[var(--text-xs)] text-[var(--color-text-muted)]">
            Lưu trữ phim chụp Panorama, cận chóp và hình ảnh nha khoa đối chiếu quá trình điều trị.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsComparing(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--color-border)] rounded-[var(--radius)] text-[var(--text-xs)] font-medium text-[var(--color-text)] hover:bg-[var(--color-bg)] transition cursor-pointer"
          >
            <Columns className="w-4 h-4 text-[var(--color-primary)]" />
            <span>So sánh Trước - Sau</span>
          </button>

          <button
            type="button"
            onClick={() => setIsUploadOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[var(--radius)] bg-[var(--color-primary)] text-[var(--color-primary-contrast)] text-[var(--text-xs)] font-medium hover:bg-[var(--color-primary-hover)] transition cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Tải ảnh X-quang</span>
          </button>
        </div>
      </div>

      {/* Filter Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[var(--text-xs)]">
        <button
          type="button"
          onClick={() => setFilterType("all")}
          className={`px-3 py-1.5 rounded-[var(--radius)] font-medium transition cursor-pointer whitespace-nowrap ${
            filterType === "all"
              ? "bg-[var(--color-primary)] text-[var(--color-primary-contrast)]"
              : "border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          Tất cả ảnh ({images.length})
        </button>
        {IMAGE_TYPES.map(({ type, label }) => (
          <button
            key={type}
            type="button"
            onClick={() => setFilterType(type)}
            className={`px-3 py-1.5 rounded-[var(--radius)] font-medium transition cursor-pointer whitespace-nowrap ${
              filterType === type
                ? "bg-[var(--color-primary)] text-[var(--color-primary-contrast)]"
                : "border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-muted)] hover:bg-[var(--color-bg)]"
            }`}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setFilterType("comparison")}
          className={`px-3 py-1.5 rounded-[var(--radius)] font-medium transition cursor-pointer whitespace-nowrap ${
            filterType === "comparison"
              ? "bg-[var(--color-primary)] text-[var(--color-primary-contrast)]"
              : "border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
          }`}
        >
          Bộ so sánh Trước / Sau
        </button>
      </div>

      {/* Grid of Medical Images */}
      {isLoading ? (
        <div className="py-16 text-center">
          <div className="inline-block w-8 h-8 border-3 border-[var(--color-primary)] border-t-transparent rounded-full animate-spin" />
          <p className="mt-2 text-[var(--text-sm)] text-[var(--color-text-muted)]">
            Đang tải thư viện phim...
          </p>
        </div>
      ) : filteredImages.length === 0 ? (
        <div className="text-center py-12 p-6 rounded-[var(--radius)] border border-dashed border-[var(--color-border)] bg-[var(--color-surface)]">
          <Layers className="w-10 h-10 text-[var(--color-text-muted)] mx-auto mb-2 opacity-50" />
          <p className="text-[var(--text-sm)] font-medium text-[var(--color-text)]">
            Chưa có hình ảnh nào trong danh mục này
          </p>
          <p className="text-[var(--text-xs)] text-[var(--color-text-muted)] mt-1">
            Bấm nút &ldquo;Tải ảnh X-quang&rdquo; để thêm phim chụp vào hồ sơ điều trị.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredImages.map((img) => (
            <div
              key={img.id}
              className="group flex flex-col rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden shadow-xs hover:border-[var(--color-primary)] transition"
            >
              {/* Thumbnail Area */}
              <button
                type="button"
                aria-label={`Xem ${img.title}`}
                className="relative block w-full aspect-video bg-slate-900 cursor-pointer overflow-hidden focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-400"
                onClick={() => {
                  setLightboxImage(img);
                  setZoomLevel(1);
                  setRotation(0);
                  setIsInverted(false);
                }}
              >
                <MedicalImagePreview image={img} className="w-full h-full object-contain group-hover:scale-102 transition duration-200" />
                <span className="absolute inset-0 bg-slate-950/20 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2">
                  <span className="px-3 py-1 rounded-[var(--radius)] bg-slate-900/80 text-white text-[12px] font-medium flex items-center gap-1.5 backdrop-blur-xs">
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Xem phóng to</span>
                  </span>
                </span>

                {/* Role badge (Before / After) */}
                {img.comparisonRole === "before" && (
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-[var(--radius)] bg-red-600 text-white text-[11px] font-bold shadow-xs">
                    Trước điều trị
                  </span>
                )}
                {img.comparisonRole === "after" && (
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-[var(--radius)] bg-emerald-600 text-white text-[11px] font-bold shadow-xs">
                    Sau điều trị
                  </span>
                )}

                {/* Tooth number if applicable */}
                {img.toothNumber && (
                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-[var(--radius)] bg-slate-900/80 text-white text-[11px] font-mono tabular-nums">
                    R{img.toothNumber}
                  </span>
                )}
              </button>

              {/* Card Meta Content */}
              <div className="p-3.5 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-[14px] font-semibold text-[var(--color-text)] line-clamp-1">
                      {img.title}
                    </h4>
                    <span className="shrink-0 px-2 py-0.5 rounded-[var(--radius)] bg-[var(--status-info-bg)] text-[var(--status-info-fg)] text-[11px] font-medium">
                      {IMAGE_TYPES.find((t) => t.type === img.type)?.label || img.type}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 text-[var(--text-xs)] text-[var(--color-text-muted)] mt-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span className="tabular-nums">Chụp ngày: {formatDate(img.capturedAt ?? "")}</span>
                  </div>

                  {img.notes && (
                    <p className="text-[var(--text-xs)] text-[var(--color-text)] mt-2 line-clamp-2 bg-[var(--color-bg)] p-2 rounded-[var(--radius)]">
                      {img.notes}
                    </p>
                  )}
                </div>

                {/* Card Action footer */}
                <div className="flex items-center justify-between pt-3 mt-3 border-t border-[var(--color-border)]">
                  <button
                    type="button"
                    onClick={() => {
                      if (!beforeImage) {
                        setBeforeImage(img);
                        showToast(`Đã gán "${img.title}" làm ảnh Trước điều trị.`, "info");
                      } else {
                        setAfterImage(img);
                        showToast(`Đã gán "${img.title}" làm ảnh Sau điều trị. Mở so sánh.`, "info");
                        setIsComparing(true);
                      }
                    }}
                    className="text-[12px] font-medium text-[var(--color-primary)] hover:underline cursor-pointer"
                  >
                    Gán so sánh
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteImage(img.id, img.title)}
                    aria-label={`Xóa ảnh ${img.title}`}
                    className="p-1 text-[var(--color-text-muted)] hover:text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)] rounded transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {isUploadOpen && (
        <MedicalImageUploadDialog
          patientId={patientId}
          onClose={() => setIsUploadOpen(false)}
          onUploaded={(newImg) => {
            setImages((prev) => [newImg, ...prev]);
            if (newImg.comparisonRole === "before") setBeforeImage(newImg);
            if (newImg.comparisonRole === "after") setAfterImage(newImg);
          }}
        />
      )}

      {/* Lightbox Zoom / Pan Viewer */}
      {lightboxImage && (
        <div role="dialog" aria-modal="true" aria-label={lightboxImage.title}
          onKeyDown={(event) => { if (event.key === "Escape") setLightboxImage(null); }}
          className="fixed inset-0 z-50 flex flex-col bg-white text-slate-900">
          {/* Lightbox Toolbar */}
          <div className="flex items-center justify-between flex-wrap gap-3 px-4 py-3 border-b border-slate-200 bg-white">
            <div>
              <h3 className="text-[16px] font-semibold text-slate-900">
                {lightboxImage.title}
              </h3>
              <p className="text-[12px] text-slate-600">
                Chụp ngày: {formatDate(lightboxImage.capturedAt ?? "")} • {lightboxImage.toothNumber ? `Răng: ${lightboxImage.toothNumber}` : "Toàn hàm"}
              </p>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setZoomLevel((prev) => Math.min(prev + 0.25, 3))}
                title="Phóng to"
                className="p-2 rounded bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel((prev) => Math.max(prev - 0.25, 0.5))}
                title="Thu nhỏ"
                className="p-2 rounded bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((prev) => (prev + 90) % 360)}
                title="Xoay 90 độ"
                className="p-2 rounded bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsInverted((prev) => !prev)}
                title="Đảo âm bản X-quang"
                className={`p-2 rounded transition cursor-pointer ${
                  isInverted ? "bg-amber-100 text-amber-900" : "bg-slate-100 hover:bg-slate-200"
                }`}
              >
                <SunMedium className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoomLevel(1);
                  setRotation(0);
                  setIsInverted(false);
                }}
                className="px-2.5 py-1 text-[12px] rounded bg-slate-100 hover:bg-slate-200 transition cursor-pointer"
              >
                Đặt lại
              </button>

              <div className="h-6 w-px bg-slate-700 mx-1" />

              <button
                type="button"
                ref={closeLightboxRef}
                onClick={() => setLightboxImage(null)}
                aria-label="Đóng"
                className="p-2 rounded bg-slate-100 hover:bg-red-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {isDicomType(lightboxImage.contentType) ? (
            <DicomViewer key={lightboxImage.id} image={lightboxImage} transform={{
              transform: `scale(${zoomLevel}) rotate(${rotation}deg)`,
              filter: isInverted ? "invert(1)" : "none"
            }} />
          ) : (
            <div className="flex-1 overflow-auto flex items-center justify-center p-6">
              <div
                style={{
                  transform: `scale(${zoomLevel}) rotate(${rotation}deg)`,
                  filter: isInverted ? "invert(1) hue-rotate(180deg)" : "none",
                  transition: "transform 0.15s ease-out, filter 0.2s"
                }}
                className="relative max-w-4xl max-h-[75vh] w-full h-[75vh]"
              >
                <MedicalImagePreview image={lightboxImage} className="w-full h-full object-contain select-none" />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Side-by-Side Comparison Modal (Before vs After) */}
      {isComparing && (
        <div className="fixed inset-0 z-50 flex flex-col bg-white text-slate-900">
          {/* Comparison Topbar */}
          <div className="flex items-center justify-between flex-wrap gap-3 px-4 py-3 border-b border-slate-200 bg-white">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Columns className="w-5 h-5 text-[var(--color-primary)]" />
              <h3 className="text-[16px] font-semibold text-slate-900">
                So sánh ảnh trước và sau điều trị
              </h3>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsComparing(false)}
                className="px-3 py-1 text-[12px] rounded bg-slate-100 hover:bg-slate-200 text-slate-900 cursor-pointer"
              >
                Đóng so sánh
              </button>
            </div>
          </div>

          {/* Split Screen 50/50 */}
          <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 overflow-y-auto">
            {/* Panel 1: Trước điều trị (Before) */}
            <div className="flex flex-col p-4 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2 border-b border-slate-200">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded bg-slate-100 text-slate-800 text-[12px] font-semibold">
                    Trước điều trị
                  </span>
                  <span className="text-[13px] font-medium text-slate-700">
                    {beforeImage?.title || "Chưa chọn ảnh"}
                  </span>
                </div>

                {/* Dropdown to pick before image */}
                <select
                  aria-label="Chọn ảnh Trước can thiệp"
                  value={beforeImage?.id || ""}
                  onChange={(e) => {
                    const found = images.find((img) => img.id === e.target.value);
                    if (found) setBeforeImage(found);
                  }}
                  className="px-2 py-1 max-w-full text-[12px] bg-white text-slate-900 border border-slate-300 rounded cursor-pointer"
                >
                  <option value="">-- Đổi ảnh Trước --</option>
                  {images.map((img) => (
                    <option key={img.id} value={img.id}>
                      {img.title} ({formatDate(img.capturedAt ?? "")})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex-1 relative flex items-center justify-center bg-slate-100 rounded border border-slate-200 overflow-hidden">
                {beforeImage ? (
                  <div className="relative w-full h-full min-h-[300px]">
                    <MedicalImagePreview image={beforeImage} className="w-full h-full object-contain" />
                  </div>
                ) : (
                  <p className="text-[13px] text-slate-500">Chưa chọn ảnh đối chiếu trước điều trị</p>
                )}
              </div>

              {beforeImage && (
                <div className="mt-2 text-[12px] text-slate-600 flex items-center justify-between">
                  <span>Chụp ngày: {formatDate(beforeImage.capturedAt ?? "")}</span>
                  <span>{beforeImage.notes || "Không có ghi chú"}</span>
                </div>
              )}
            </div>

            {/* Panel 2: Sau điều trị (After) */}
            <div className="flex flex-col p-4 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2 border-b border-slate-200">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded bg-brand-soft text-brand text-[12px] font-semibold">
                    Sau điều trị
                  </span>
                  <span className="text-[13px] font-medium text-slate-700">
                    {afterImage?.title || "Chưa chọn ảnh"}
                  </span>
                </div>

                {/* Dropdown to pick after image */}
                <select
                  aria-label="Chọn ảnh Sau can thiệp"
                  value={afterImage?.id || ""}
                  onChange={(e) => {
                    const found = images.find((img) => img.id === e.target.value);
                    if (found) setAfterImage(found);
                  }}
                  className="px-2 py-1 max-w-full text-[12px] bg-white text-slate-900 border border-slate-300 rounded cursor-pointer"
                >
                  <option value="">-- Đổi ảnh Sau --</option>
                  {images.map((img) => (
                    <option key={img.id} value={img.id}>
                      {img.title} ({formatDate(img.capturedAt ?? "")})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex-1 relative flex items-center justify-center bg-slate-100 rounded border border-slate-200 overflow-hidden">
                {afterImage ? (
                  <div className="relative w-full h-full min-h-[300px]">
                    <MedicalImagePreview image={afterImage} className="w-full h-full object-contain" />
                  </div>
                ) : (
                  <p className="text-[13px] text-slate-500">Chưa chọn ảnh đối chiếu sau điều trị</p>
                )}
              </div>

              {afterImage && (
                <div className="mt-2 text-[12px] text-slate-600 flex items-center justify-between">
                  <span>Chụp ngày: {formatDate(afterImage.capturedAt ?? "")}</span>
                  <span>{afterImage.notes || "Không có ghi chú"}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
