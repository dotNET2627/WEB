export type PatientSource = "Staff" | "Portal";
export type PatientVerificationStatus = "Pending" | "Verified";

export interface PatientClinicMembership {
  clinicId: string;
  legacyPatientCode?: string | null;
  firstVisitAt?: string | null;
  addedAt: string;
}

export interface PatientListItem {
  id: string;
  primaryDoctorId?: string | null;
  primaryDoctorName?: string | null;
  email?: string | null;
  patientCode?: string;
  fullName: string;
  phoneNumber?: string;
  dateOfBirth?: string; // ISO date string or yyyy-MM-dd
  source?: PatientSource;
  verificationStatus?: PatientVerificationStatus;
  verifiedAt?: string | null;
  clinics?: PatientClinicMembership[];
  createdAt?: string;
  updatedAt?: string;
}

export interface PatientDetail extends PatientListItem {
  gender?: string;
  address?: string;
  emergencyContact?: {
    fullName?: string;
    phoneNumber?: string;
    relationship?: string;
  };
  medicalHistory?: MedicalHistoryItem[];
  odontogram?: ToothCondition[];
}

export interface CreatePatientRequest {
  fullName: string;
  primaryDoctorId?: string;
  email?: string;
  phoneNumber?: string;
  dateOfBirth?: string; // yyyy-MM-dd
}

export interface UpdatePatientRequest {
  fullName: string;
  primaryDoctorId?: string;
  clearPrimaryDoctor?: boolean;
  email?: string;
  phoneNumber?: string;
  dateOfBirth?: string;
}

// 5 Anatomical Surfaces: Mesial (Gần), Distal (Xa), Occlusal/Incisal (Nhai), Buccal/Vestibular (Ngoài), Lingual/Palatal (Trong)
export type ToothSurface = "M" | "D" | "O" | "B" | "L";

export type ToothConditionType =
  | "healthy"     // Khỏe mạnh
  | "caries"      // Sâu răng (Đỏ)
  | "filled"      // Đã trám (Xanh dương)
  | "extracted"   // Đã nhổ (Gạch chéo xám)
  | "crown"       // Răng sứ (Cam/Hổ phách)
  | "root_canal"  // Điều trị tủy (Tím)
  | "bridge"      // Cầu răng
  | "implant";    // Cấy ghép Implant

export interface ToothCondition {
  toothNumber: number; // 11-48 (Vĩnh viễn), 51-85 (Răng sữa)
  condition: ToothConditionType;
  surfaces?: ToothSurface[];
  notes?: string;
  updatedAt?: string;
}

export interface MedicalHistoryItem {
  id: string;
  type: "allergy" | "chronic" | "medication" | "other";
  name: string;
  severity: "mild" | "moderate" | "severe";
  notes?: string;
  createdAt: string;
}

export type MedicalImageType =
  | "xray"        // Phim X-quang
  | "intraoral"    // Ảnh trong miệng
  | "extraoral";   // Ảnh ngoài mặt

export const IMAGE_TYPES: { type: MedicalImageType; label: string }[] = [
  { type: "xray", label: "Phim X-quang" },
  { type: "intraoral", label: "Ảnh trong miệng" },
  { type: "extraoral", label: "Ảnh ngoài mặt" }
];

export interface TreatmentProgressInput {
  date: string;
  doctorId: string | null;
  album: MedicalImageType | null;
  currentTreatment: string;
  nextTreatment: string;
}

export interface TreatmentProgressEntry extends TreatmentProgressInput {
  id: string;
  doctorName: string | null;
  version: string;
  createdAt: string;
}

export interface TreatmentWorkRow {
  images: Pick<MedicalImage, "id" | "title" | "url" | "contentType">[];
  id: string;
  patientId: string;
  patientName: string;
  patientCode: string | null;
  doctorName: string | null;
  currentTreatment: string;
  nextTreatment: string;
  date: string;
}

export interface MedicalImage {
  id: string;
  patientId: string;
  type: MedicalImageType;
  title: string;
  url: string;
  contentType: string;
  toothNumber?: number;
  capturedAt: string | null;
  notes?: string;
  comparisonRole?: "before" | "after" | "regular";
}
