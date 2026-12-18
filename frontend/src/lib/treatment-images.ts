export const MAX_MEDICAL_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_PROGRESS_IMAGES = 10;

export interface MedicalImageFileLike {
  name: string;
  type: string;
  size: number;
}

export type MedicalImageValidation =
  | { ok: true; type: string }
  | { ok: false; error: string };

export function validateMedicalImageFile(file: MedicalImageFileLike): MedicalImageValidation {
  const dicom = /\.(dcm|dicom)$/i.test(file.name);
  if (!dicom && !["image/jpeg", "image/png"].includes(file.type)) {
    return { ok: false, error: "Chỉ chấp nhận ảnh JPG, PNG hoặc tệp DICOM." };
  }
  if (file.size <= 0) return { ok: false, error: "Tệp ảnh rỗng." };
  if (file.size > MAX_MEDICAL_IMAGE_BYTES) return { ok: false, error: "Mỗi ảnh tối đa 15 MB." };
  return { ok: true, type: dicom ? "application/dicom" : file.type };
}

export function normalizeMedicalImageFile(file: File): File {
  const result = validateMedicalImageFile(file);
  if (!result.ok) throw new Error(result.error);
  if (result.type === file.type) return file;
  return new File([file], file.name, { type: result.type, lastModified: file.lastModified });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}
