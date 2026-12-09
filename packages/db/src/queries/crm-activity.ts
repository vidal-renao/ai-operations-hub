import { and, desc, eq } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { auditLog } from '../schema/itsm.js';

export type CrmActivityEntity = 'crm_account' | 'crm_contact' | 'crm_deal' | 'crm_task';

/** A record's audit trail. Payload is intentionally omitted from the CRM view. */
export async function listCrmActivity(
  db: HubDb,
  tenantId: string,
  entityType: CrmActivityEntity,
  entityId: string,
  limit = 20,
  offset = 0,
) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
    throw new RangeError('Invalid CRM activity pagination');
  }
  return db.select({
    id: auditLog.id,
    action: auditLog.action,
    actorId: auditLog.actorId,
    createdAt: auditLog.createdAt,
  }).from(auditLog)
    .where(and(
      eq(auditLog.tenantId, tenantId),
      eq(auditLog.entityType, entityType),
      eq(auditLog.entityId, entityId),
    ))
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(limit)
    .offset(offset);
}
