import { eq, and, desc } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { TenantRowNotFoundError } from './errors.js';
import { itsmTicket, itsmAsset, itsmComment, auditLog } from '../schema/itsm.js';
import type {
  ItsmTicket, NewItsmTicket,
  ItsmAsset, NewItsmAsset,
  ItsmComment,
  AuditLog, NewAuditLog,
} from '../schema/itsm.js';

// ── tickets ──────────────────────────────────────────────────────────────────

export interface TicketFilters {
  status?:   string | undefined;
  priority?: string | undefined;
}

export async function listTickets(
  db: HubDb,
  tenantId: string,
  filters: TicketFilters = {},
): Promise<ItsmTicket[]> {
  const conditions = [eq(itsmTicket.tenantId, tenantId)];
  if (filters.status)   conditions.push(eq(itsmTicket.status, filters.status));
  if (filters.priority) conditions.push(eq(itsmTicket.priority, filters.priority));

  return db
    .select()
    .from(itsmTicket)
    .where(and(...conditions))
    .orderBy(desc(itsmTicket.createdAt));
}

export async function getTicket(db: HubDb, tenantId: string, id: string): Promise<ItsmTicket | null> {
  const rows = await db.select().from(itsmTicket)
    .where(and(eq(itsmTicket.tenantId, tenantId), eq(itsmTicket.id, id)));
  return rows[0] ?? null;
}

/** A ticket may only reference an asset of its own tenant (asset_id is a plain FK). */
async function assertAssetInTenant(db: HubDb, tenantId: string, assetId: string): Promise<void> {
  const rows = await db.select({ id: itsmAsset.id }).from(itsmAsset)
    .where(and(eq(itsmAsset.tenantId, tenantId), eq(itsmAsset.id, assetId)));
  if (rows.length === 0) throw new TenantRowNotFoundError('asset');
}

export type CreateTicketData = Omit<NewItsmTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'>;

export async function createTicket(
  db: HubDb,
  data: CreateTicketData,
): Promise<ItsmTicket> {
  if (data.assetId) await assertAssetInTenant(db, data.tenantId, data.assetId);
  // ticketNumber is set by DB trigger before insert completes; cast is safe.
  const rows = await db.insert(itsmTicket).values(data as NewItsmTicket).returning();
  const row = rows[0];
  if (!row) throw new Error('createTicket: insert returned no rows');
  return row;
}

export interface UpdateTicketData {
  title?:       string | undefined;
  description?: string | null | undefined;
  status?:      string | undefined;
  priority?:    string | undefined;
  assigneeId?:  string | null | undefined;
  assetId?:     string | null | undefined;
}

export async function updateTicket(
  db: HubDb,
  tenantId: string,
  id: string,
  data: UpdateTicketData,
): Promise<ItsmTicket> {
  if (data.assetId) await assertAssetInTenant(db, tenantId, data.assetId);
  // Build patch only from defined fields (exactOptionalPropertyTypes forbids spreading optionals).
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (data.title       !== undefined) patch['title']       = data.title;
  if (data.description !== undefined) patch['description'] = data.description;
  if (data.status      !== undefined) patch['status']      = data.status;
  if (data.priority    !== undefined) patch['priority']    = data.priority;
  if (data.assigneeId  !== undefined) patch['assigneeId']  = data.assigneeId;
  if (data.assetId     !== undefined) patch['assetId']     = data.assetId;

  const rows = await db
    .update(itsmTicket)
    // SAFETY: patch keys match itsmTicket columns; runtime validated above.
    .set(patch as Parameters<ReturnType<typeof db.update>['set']>[0])
    .where(and(eq(itsmTicket.tenantId, tenantId), eq(itsmTicket.id, id)))
    .returning();
  const row = rows[0];
  if (!row) throw new TenantRowNotFoundError('ticket');
  return row;
}

// ── assets ───────────────────────────────────────────────────────────────────

export async function listAssets(db: HubDb, tenantId: string): Promise<ItsmAsset[]> {
  return db
    .select()
    .from(itsmAsset)
    .where(eq(itsmAsset.tenantId, tenantId))
    .orderBy(itsmAsset.name);
}

export async function createAsset(
  db: HubDb,
  data: Omit<NewItsmAsset, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<ItsmAsset> {
  const rows = await db.insert(itsmAsset).values(data).returning();
  const row = rows[0];
  if (!row) throw new Error('createAsset: insert returned no rows');
  return row;
}

// ── comments ─────────────────────────────────────────────────────────────────

export async function listComments(db: HubDb, tenantId: string, ticketId: string): Promise<ItsmComment[]> {
  return db
    .select()
    .from(itsmComment)
    .where(and(eq(itsmComment.tenantId, tenantId), eq(itsmComment.ticketId, ticketId)))
    .orderBy(itsmComment.createdAt);
}

export async function addComment(
  db: HubDb,
  data: { tenantId: string; ticketId: string; authorId: string; body: string },
): Promise<ItsmComment> {
  // The ticket must belong to the same tenant: ticket_id is a plain FK, not tenant-composite.
  const ticket = await getTicket(db, data.tenantId, data.ticketId);
  if (!ticket) throw new TenantRowNotFoundError('ticket');
  const rows = await db.insert(itsmComment).values(data).returning();
  const row = rows[0];
  if (!row) throw new Error('addComment: insert returned no rows');
  return row;
}

// ── audit_log ─────────────────────────────────────────────────────────────────

export async function insertAuditEntry(db: HubDb, entry: NewAuditLog): Promise<void> {
  await db.insert(auditLog).values(entry);
}

/** Reads the tenant's audit trail newest-first (trust surface — FR-IMP-05). */
export async function listAuditLog(db: HubDb, tenantId: string, limit = 50, offset = 0): Promise<AuditLog[]> {
  return db
    .select()
    .from(auditLog)
    .where(eq(auditLog.tenantId, tenantId))
    .orderBy(desc(auditLog.createdAt))
    .limit(limit)
    .offset(offset);
}
