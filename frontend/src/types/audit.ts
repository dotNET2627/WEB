import type { PagedResponse } from "@/types/api";

export interface AuditLogEntry {
  id: string;
  occurredAt: string;
  actorId: string;
  actorName: string | null;
  actorEmail: string | null;
  actorRoles: string[];
  operation: string;
  entity: string;
  entityId: string | null;
  entityName?: string | null;
  patientName?: string | null;
  patientCode?: string | null;
  clinicId: string | null;
  reason: string | null;
  before: string | null;
  after: string | null;
}

export interface AuditLookupItem {
  id: string;
  name: string;
}

export interface AuditLogPage extends PagedResponse<AuditLogEntry> {
  roles: AuditLookupItem[];
  clinics: AuditLookupItem[];
}
