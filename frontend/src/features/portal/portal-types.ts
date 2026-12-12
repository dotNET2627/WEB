export type Profile = { fullName: string; patientCode: string | null; clinicName: string; verificationStatus: "Pending" | "Verified" };
export type Doctor = { id: string; name: string; specialty: string | null };
export type Slot = { startsAt: string; endsAt: string };
export type Visit = { id: string; status: string; doctorName: string | null; startsAt: string; reason: string | null };
export type Medicine = { name: string; unit: string; quantity: number; dosage: string; instructions: string | null };
export type Prescription = { code: string; status: string; issuedAt: string | null; medicines: Medicine[] };
export type Page<T> = { items: T[]; page: number; pageSize: number; totalCount: number };

export const clinicTime = "Asia/Ho_Chi_Minh";
export const dateTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: clinicTime });
