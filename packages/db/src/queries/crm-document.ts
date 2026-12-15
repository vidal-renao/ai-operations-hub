import { and, desc, eq, ilike } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { crmDocumentLink } from '../schema/crm-document.js';
import type { CrmDocumentLink, NewCrmDocumentLink } from '../schema/crm-document.js';
import { document } from '../schema/document.js';

export type CrmDocumentTarget = 'account' | 'contact' | 'deal' | 'task';

/** Paginated document picker. The filename search treats SQL wildcards literally. */
export async function listCrmLinkableDocuments(
  db: HubDb, tenantId: string, query = '', limit = 20, offset = 0,
) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
    throw new RangeError('Invalid CRM document picker pagination');
  }
  const search = query.trim();
  const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
  return db.select({
    id: document.id, filename: document.filename, mime: document.mime,
    status: document.status, createdAt: document.createdAt,
  }).from(document)
    .where(search ? and(eq(document.tenantId, tenantId), ilike(document.filename, pattern)) : eq(document.tenantId, tenantId))
    .orderBy(desc(document.createdAt), desc(document.id))
    .limit(limit).offset(offset);
}

function targetCondition(target: CrmDocumentTarget, id: string) {
  switch (target) {
    case 'account': return eq(crmDocumentLink.accountId, id);
    case 'contact': return eq(crmDocumentLink.contactId, id);
    case 'deal': return eq(crmDocumentLink.dealId, id);
    case 'task': return eq(crmDocumentLink.taskId, id);
  }
}

/** Returns only metadata for the specified CRM record and tenant. */
export async function listCrmDocumentLinks(
  db: HubDb, tenantId: string, target: CrmDocumentTarget, targetId: string,
  limit = 20, offset = 0,
) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
    throw new RangeError('Invalid CRM document link pagination');
  }
  return db.select({
    id: crmDocumentLink.id,
    documentId: crmDocumentLink.documentId,
    filename: document.filename,
    mime: document.mime,
    status: document.status,
    createdBy: crmDocumentLink.createdBy,
    createdAt: crmDocumentLink.createdAt,
  }).from(crmDocumentLink)
    .innerJoin(document, and(
      eq(crmDocumentLink.documentId, document.id),
      eq(crmDocumentLink.tenantId, document.tenantId),
    ))
    .where(and(eq(crmDocumentLink.tenantId, tenantId), targetCondition(target, targetId)))
    .orderBy(desc(crmDocumentLink.createdAt), desc(crmDocumentLink.id))
    .limit(limit).offset(offset);
}

export async function getCrmLinkableDocument(db: HubDb, tenantId: string, id: string) {
  const rows = await db.select({ id: document.id })
    .from(document)
    .where(and(eq(document.tenantId, tenantId), eq(document.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function getCrmDocumentLink(db: HubDb, tenantId: string, id: string): Promise<CrmDocumentLink | null> {
  const rows = await db.select().from(crmDocumentLink)
    .where(and(eq(crmDocumentLink.tenantId, tenantId), eq(crmDocumentLink.id, id))).limit(1);
  return rows[0] ?? null;
}

export async function createCrmDocumentLink(
  db: HubDb, data: Pick<NewCrmDocumentLink, 'tenantId' | 'documentId' | 'accountId' | 'contactId' | 'createdBy'> &
    Partial<Pick<NewCrmDocumentLink, 'dealId' | 'taskId'>>,
): Promise<{ link: CrmDocumentLink; created: boolean }> {
  if ([data.accountId, data.contactId, data.dealId, data.taskId].filter(Boolean).length !== 1) {
    throw new Error('CRM document link requires exactly one target');
  }
  const rows = await db.insert(crmDocumentLink).values(data).onConflictDoNothing().returning();
  if (rows[0]) return { link: rows[0], created: true };
  const whereTarget = data.accountId ? eq(crmDocumentLink.accountId, data.accountId)
    : data.contactId ? eq(crmDocumentLink.contactId, data.contactId)
      : data.dealId ? eq(crmDocumentLink.dealId, data.dealId)
        : eq(crmDocumentLink.taskId, data.taskId as string);
  const existing = await db.select().from(crmDocumentLink).where(and(
    eq(crmDocumentLink.tenantId, data.tenantId),
    eq(crmDocumentLink.documentId, data.documentId),
    whereTarget,
  )).limit(1);
  if (!existing[0]) throw new Error('createCrmDocumentLink: unexpected insert conflict');
  return { link: existing[0], created: false };
}

export async function deleteCrmDocumentLink(db: HubDb, tenantId: string, id: string): Promise<CrmDocumentLink | null> {
  const rows = await db.delete(crmDocumentLink)
    .where(and(eq(crmDocumentLink.tenantId, tenantId), eq(crmDocumentLink.id, id))).returning();
  return rows[0] ?? null;
}
