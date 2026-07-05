import type { HubDb } from './client.js';
import { insertAuditEntry } from './queries/itsm.js';

export interface AuditEntry {
  tenantId:   string;
  actorId?:   string;
  action:     string;   // e.g. "itsm.ticket.create"
  entityType: string;   // e.g. "itsm_ticket"
  entityId:   string;
  payload?:   Record<string, unknown>;
}

/**
 * Writes an audit entry in the SAME db transaction as the calling mutation.
 * Must be called inside withTenant() — db IS the transaction-scoped instance.
 */
export async function audit(db: HubDb, entry: AuditEntry): Promise<void> {
  await insertAuditEntry(db, {
    tenantId:   entry.tenantId,
    actorId:    entry.actorId ?? null,
    action:     entry.action,
    entityType: entry.entityType,
    entityId:   entry.entityId,
    payload:    entry.payload ?? null,
  });
}
