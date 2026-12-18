import { apiClient } from "@/lib/api-client";
import type { PagedResponse } from "@/types/api";

export interface ClinicStaffAccount {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  lockoutEnd: string | null;
  roleIds: string[];
  isDefaultClinic: boolean;
}

export interface ClinicStaffRole {
  id: string;
  name: string;
  description: string | null;
}

const base = "/api/v1/clinic/staff-users";
const adminAuth = (password: string): RequestInit => ({ headers: { "X-Admin-Password": password } });

export const clinicStaffService = {
  list: (params: URLSearchParams, signal: AbortSignal) =>
    apiClient.get<PagedResponse<ClinicStaffAccount>>(`${base}?${params}`, { signal }),
  roles: (signal: AbortSignal) =>
    apiClient.get<ClinicStaffRole[]>(`${base}/roles`, { signal }),
  setRoles: (id: string, roleIds: string[], reason: string, password: string) =>
    apiClient.put<void, { roleIds: string[]; reason: string }>(`${base}/${id}/roles`, { roleIds, reason }, adminAuth(password)),
  remove: (id: string, reason: string, password: string) =>
    apiClient.delete<void, { reason: string }>(`${base}/${id}`, { reason }, adminAuth(password))
};
