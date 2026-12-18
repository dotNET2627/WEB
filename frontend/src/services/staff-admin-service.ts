import { apiClient } from "@/lib/api-client";
import type { PagedResponse } from "@/types/api";

export interface StaffAssignment {
  roleId: string;
  clinicId: string | null;
}

export interface StaffAccount {
  phone?: string | null;
  address?: string | null;
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  lockoutEnd: string | null;
  defaultClinicId: string | null;
  assignments: StaffAssignment[];
  isSystemAccount: boolean;
}

export interface StaffRole {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
}

export interface StaffClinic {
  id: string;
  name: string;
  isActive: boolean;
}

export interface AuditEntry {
  actorName?: string | null;
  entityName?: string | null;
  clinicName?: string | null;
  id: string;
  occurredAt: string;
  actorId: string;
  ipAddress: string | null;
  operation: string;
  entity: string;
  entityId: string | null;
  clinicId: string | null;
  reason: string | null;
  before: string | null;
  after: string | null;
}

export interface SecurityAuditAlert {
  kind: "auth.login_failed" | "patient.read_detail";
  actorId: string | null;
  clinicId: string | null;
  ipAddress: string | null;
  count: number;
  lastSeenAt: string;
}

interface AssignmentInput {
  defaultClinicId: string;
  assignments: StaffAssignment[];
  reason: string;
}

interface RoleInput {
  permissions: string[];
  reason: string;
}

const base = "/api/v1/admin";
const adminAuth = (password: string): RequestInit => ({ headers: { "X-Admin-Password": password } });

export const staffAdminService = {
  listStaff: (params: URLSearchParams, signal: AbortSignal) =>
    apiClient.get<PagedResponse<StaffAccount>>(`${base}/users?${params}`, { signal }),
  staffClinics: (signal: AbortSignal) => apiClient.get<StaffClinic[]>(`${base}/staff-clinics`, { signal }),
  listRoles: (signal: AbortSignal) =>
    apiClient.get<{ roles: StaffRole[]; permissions: string[] }>(`${base}/roles`, { signal }),
  createStaff: (data: AssignmentInput & { fullName: string; email: string; password: string; phone?: string; address?: string }, adminPassword: string) =>
    apiClient.post<{ id: string }, typeof data>(`${base}/users`, data, adminAuth(adminPassword)),
  editProfile: (id: string, data: { fullName: string; phone: string; address: string; reason: string }, password: string) =>
    apiClient.put(`/api/v1/admin/users/${id}/profile`, data, adminAuth(password)),
  saveAssignments: (id: string, data: AssignmentInput, adminPassword: string) =>
    apiClient.put<void, AssignmentInput>(`${base}/users/${id}/assignments`, data, adminAuth(adminPassword)),
  setStatus: (id: string, isActive: boolean, reason: string, adminPassword: string) =>
    apiClient.patch(`${base}/users/${id}/toggle-status`, { isActive, reason }, adminAuth(adminPassword)),
  unlock: (id: string, reason: string, adminPassword: string) =>
    apiClient.post<void, { reason: string }>(`${base}/users/${id}/unlock`, { reason }, adminAuth(adminPassword)),
  createRole: (data: RoleInput & { name: string; description: string }, adminPassword: string) =>
    apiClient.post<{ id: string }, typeof data>(`${base}/roles`, data, adminAuth(adminPassword)),
  updateRole: (id: string, data: RoleInput, adminPassword: string) =>
    apiClient.put<void, RoleInput>(`${base}/roles/${id}/permissions`, data, adminAuth(adminPassword)),
  listAudit: (params: URLSearchParams, signal: AbortSignal) =>
    apiClient.get<PagedResponse<AuditEntry>>(`${base}/audit-logs?${params}`, { signal }),
  auditAlerts: (signal: AbortSignal) =>
    apiClient.get<SecurityAuditAlert[]>(`${base}/audit-logs/security-alerts`, { signal }),
  exportAudit: (params: URLSearchParams, adminPassword: string) =>
    apiClient.postBlob(`${base}/audit-logs/export`, {
      actorId: params.get("actorId"), operation: params.get("operation"),
      from: params.get("from"), to: params.get("to")
    }, adminAuth(adminPassword))
};
