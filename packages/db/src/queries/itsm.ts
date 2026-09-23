import { eq, and, desc, asc, isNull, lte, notInArray } from 'drizzle-orm';
import type { HubDb } from '../client.js';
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

export async function getTicket(db: HubDb, id: string): Promise<ItsmTicket | null> {
  const rows = await db.select().from(itsmTicket).where(eq(itsmTicket.id, id));
  return rows[0] ?? null;
}

export type CreateTicketData = Omit<NewItsmTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'>;

export async function createTicket(
  db: HubDb,
  data: CreateTicketData,
): Promise<ItsmTicket> {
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
  slaDueAt?:    Date | null | undefined;
  clientId?:    string | null | undefined;
  source?:      string | undefined;
}

export async function updateTicket(
  db: HubDb,
  id: string,
  data: UpdateTicketData,
): Promise<ItsmTicket> {
  // Build patch only from defined fields (exactOptionalPropertyTypes forbids spreading optionals).
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (data.title       !== undefined) patch['title']       = data.title;
  if (data.description !== undefined) patch['description'] = data.description;
  if (data.status      !== undefined) patch['status']      = data.status;
  if (data.priority    !== undefined) patch['priority']    = data.priority;
  if (data.assigneeId  !== undefined) patch['assigneeId']  = data.assigneeId;
  if (data.assetId     !== undefined) patch['assetId']     = data.assetId;
  if (data.slaDueAt    !== undefined) patch['slaDueAt']    = data.slaDueAt;
  if (data.clientId    !== undefined) patch['clientId']    = data.clientId;
  if (data.source      !== undefined) patch['source']      = data.source;

  const rows = await db
    .update(itsmTicket)
    // SAFETY: patch keys match itsmTicket columns; runtime validated above.
    .set(patch as Parameters<ReturnType<typeof db.update>['set']>[0])
    .where(eq(itsmTicket.id, id))
    .returning();
  const row = rows[0];
  if (!row) throw new Error('updateTicket: no ticket found with id ' + id);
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

export interface UpdateAssetData {
  name?:         string | undefined;
  type?:         string | undefined;
  serialNumber?: string | null | undefined;
  status?:       string | undefined;
  assignedTo?:   string | null | undefined;
  clientId?:     string | null | undefined;
  attributes?:   Record<string, unknown> | undefined;
}

export async function updateAsset(
  db: HubDb,
  id: string,
  data: UpdateAssetData,
): Promise<ItsmAsset> {
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (data.name         !== undefined) patch['name']         = data.name;
  if (data.type         !== undefined) patch['type']         = data.type;
  if (data.serialNumber !== undefined) patch['serialNumber'] = data.serialNumber;
  if (data.status       !== undefined) patch['status']       = data.status;
  if (data.assignedTo   !== undefined) patch['assignedTo']   = data.assignedTo;
  if (data.clientId     !== undefined) patch['clientId']     = data.clientId;
  if (data.attributes   !== undefined) patch['attributes']   = data.attributes;

  const rows = await db
    .update(itsmAsset)
    // SAFETY: patch keys are restricted to validated itsmAsset columns above.
    .set(patch as Parameters<ReturnType<typeof db.update>['set']>[0])
    .where(eq(itsmAsset.id, id))
    .returning();
  const row = rows[0];
  if (!row) throw new Error('updateAsset: no asset found with id ' + id);
  return row;
}

// ── SLA escalation queue ────────────────────────────────────────────────────

export interface SlaBreachCandidate {
  id: string;
  tenantId: string;
}

/** Service-role candidate scan. Mutations are re-checked inside withTenant(). */
export async function listOverdueSlaCandidates(
  db: HubDb,
  limit = 10,
): Promise<SlaBreachCandidate[]> {
  return db
    .select({ id: itsmTicket.id, tenantId: itsmTicket.tenantId })
    .from(itsmTicket)
    .where(and(
      isNull(itsmTicket.slaBreachedAt),
      lte(itsmTicket.slaDueAt, new Date()),
      notInArray(itsmTicket.status, ['resolved', 'closed']),
    ))
    .orderBy(asc(itsmTicket.slaDueAt))
    .limit(Math.max(1, Math.min(limit, 50)));
}

/** Atomic idempotency guard: concurrent runners receive null after the first claim. */
export async function claimSlaBreach(
  db: HubDb,
  id: string,
  breachedAt = new Date(),
): Promise<ItsmTicket | null> {
  const rows = await db
    .update(itsmTicket)
    .set({ slaBreachedAt: breachedAt, updatedAt: breachedAt })
    .where(and(
      eq(itsmTicket.id, id),
      isNull(itsmTicket.slaBreachedAt),
      lte(itsmTicket.slaDueAt, breachedAt),
      notInArray(itsmTicket.status, ['resolved', 'closed']),
    ))
    .returning();
  return rows[0] ?? null;
}

// ── comments ─────────────────────────────────────────────────────────────────

export async function listComments(db: HubDb, ticketId: string): Promise<ItsmComment[]> {
  return db
    .select()
    .from(itsmComment)
    .where(eq(itsmComment.ticketId, ticketId))
    .orderBy(itsmComment.createdAt);
}

export async function addComment(
  db: HubDb,
  data: { tenantId: string; ticketId: string; authorId: string; body: string },
): Promise<ItsmComment> {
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
export async function listAuditLog(db: HubDb, limit = 50, offset = 0): Promise<AuditLog[]> {
  return db
    .select()
    .from(auditLog)
    .orderBy(desc(auditLog.createdAt))
    .limit(limit)
    .offset(offset);
}
