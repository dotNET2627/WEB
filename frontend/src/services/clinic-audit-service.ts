import { apiClient } from "@/lib/api-client";
import type { AuditLogPage } from "@/types/audit";

export const clinicAuditService = {
  list: (params: URLSearchParams, signal: AbortSignal) =>
    apiClient.get<AuditLogPage>(`/api/v1/audit-logs?${params}`, { signal })
};
