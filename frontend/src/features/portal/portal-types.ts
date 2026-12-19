export type Profile = {
  fullName: string;
  patientCode: string | null;
  clinicName: string;
  verificationStatus: "Pending" | "Verified";
  clinics?: PortalClinic[];
  currentClinicId?: string;
};
export type PortalClinic = { id: string; name: string; joined: boolean };
export type PortalInvoiceLine = {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  toothNumber?: string | null;
};
export type PortalProfileSummary = { patientId: string; clinicId: string; fullName: string; patientCode: string | null; clinicName: string; relationship: string; verifiedAt: string | null; lastUsedAt: string | null };
export type PortalProfiles = { activePatientId: string | null; profiles: PortalProfileSummary[] };
export type Doctor = { id: string; name: string; specialty: string | null };
export type Slot = { startsAt: string; endsAt: string };
export type Visit = {
  id: string;
  status: string;
  doctorName: string | null;
  startsAt: string;
  reason: string | null;
  clinicId?: string | null;
  clinicName?: string | null;
};
export type Medicine = { name: string; unit: string; quantity: number; dosage: string; instructions: string | null };
export type Prescription = { code: string; status: string; issuedAt: string | null; medicines: Medicine[] };
export type Invoice = {
  id?: string;
  invoiceNumber: string;
  status: string;
  totalAmount: number;
  outstandingAmount: number;
  issuedAt: string;
  subTotal?: number;
  discountAmount?: number;
  notes?: string | null;
  lines?: PortalInvoiceLine[];
};
export type PortalMedicalHistory = { type: string; name: string; severity: string | null; note: string | null; updatedAt: string };
export type PortalTooth = { toothNumber: number; condition: string; surfaces: string[]; note: string | null };
export type PortalTreatmentStep = {
  id: string;
  stepName: string;
  status: string;
  toothNumber: string | null;
  doctorName: string | null;
  notes: string | null;
  orderIndex: number;
};
export type PortalTreatmentPlan = {
  id: string;
  name: string;
  status: string;
  doctorName: string | null;
  startDate: string;
  endDate: string | null;
  notes: string | null;
  steps: PortalTreatmentStep[];
};
export type PortalTreatmentProgress = {
  id: string;
  date: string;
  doctorName: string | null;
  currentTreatment: string;
  nextTreatment: string;
  createdAt: string;
};
export type Page<T> = { items: T[]; page: number; pageSize: number; totalCount: number };

export const clinicTime = "Asia/Ho_Chi_Minh";
export const dateTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: clinicTime });
