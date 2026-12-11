import { and, count, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { crmAccount, crmContact, crmDeal } from '../schema/crm.js';
import type { CrmAccount, CrmContact, CrmDeal, CrmDealStage } from '../schema/crm.js';
export {
  listCrmTasks, getCrmTask, createCrmTask, updateCrmTask,
  listCrmAccountOptions, listCrmContactOptions, listCrmDealOptions,
} from './crm-work.js';
export type { CreateCrmTaskData, UpdateCrmTaskData, CrmTaskListFilters } from './crm-work.js';

/**
 * CRM repositories (spec 0010 §8 task 2). Every function takes the transaction-scoped
 * `db` from withTenant() and filters by tenantId explicitly as defence in depth on top of RLS.
 * Cross-entity references are verified in the same transaction (spec §2, §6).
 */

/** A referenced account/contact does not exist in the caller's tenant. Routers map it to BAD_REQUEST. */
export class CrmReferenceNotFoundError extends Error {
  constructor(readonly entity: 'account' | 'contact') {
    super(`Referenced ${entity} not found`);
    this.name = 'CrmReferenceNotFoundError';
  }
}

export interface PageParams { page: number; pageSize: number }
export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }

export interface Changed<T> { before: T; after: T }

/** Partial that tolerates explicit `undefined` (exactOptionalPropertyTypes). */
export type Patch<T> = { [K in keyof T]?: T[K] | undefined };

function offsetOf(p: PageParams): number {
  return (p.page - 1) * p.pageSize;
}

function escapeLike(v: string): string {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

async function assertAccountInTenant(db: HubDb, tenantId: string, id: string): Promise<void> {
  const rows = await db.select({ id: crmAccount.id }).from(crmAccount)
    .where(and(eq(crmAccount.tenantId, tenantId), eq(crmAccount.id, id)));
  if (rows.length === 0) throw new CrmReferenceNotFoundError('account');
}

async function assertContactInTenant(db: HubDb, tenantId: string, id: string): Promise<void> {
  const rows = await db.select({ id: crmContact.id }).from(crmContact)
    .where(and(eq(crmContact.tenantId, tenantId), eq(crmContact.id, id)));
  if (rows.length === 0) throw new CrmReferenceNotFoundError('contact');
}

// "before" reads of the update functions take a row lock (SELECT ... FOR UPDATE) inside the same
// transaction, so concurrent updates serialize and the audit `from` values are accurate.
async function lockCrmAccount(db: HubDb, tenantId: string, id: string): Promise<CrmAccount | null> {
  const rows = await db.select().from(crmAccount)
    .where(and(eq(crmAccount.tenantId, tenantId), eq(crmAccount.id, id))).for('update');
  return rows[0] ?? null;
}

async function lockCrmContact(db: HubDb, tenantId: string, id: string): Promise<CrmContact | null> {
  const rows = await db.select().from(crmContact)
    .where(and(eq(crmContact.tenantId, tenantId), eq(crmContact.id, id))).for('update');
  return rows[0] ?? null;
}

async function lockCrmDeal(db: HubDb, tenantId: string, id: string): Promise<CrmDeal | null> {
  const rows = await db.select().from(crmDeal)
    .where(and(eq(crmDeal.tenantId, tenantId), eq(crmDeal.id, id))).for('update');
  return rows[0] ?? null;
}

async function countWhere(db: HubDb, table: typeof crmAccount | typeof crmContact | typeof crmDeal, where: SQL | undefined): Promise<number> {
  const rows = await db.select({ n: count() }).from(table).where(where);
  return rows[0]?.n ?? 0;
}

/** Normalizes a validated decimal string to exactly 2 decimals (string math, no floats). */
export function normalizeAmount(v: string): string {
  const [rawInt = '0', frac = ''] = v.split('.');
  const int = rawInt.replace(/^0+(?=\d)/, ''); // canonical form: no leading zeros (the Zod schema rejects them)
  return `${int}.${frac.padEnd(2, '0')}`;
}

// ── accounts ─────────────────────────────────────────────────────────────────

export async function listCrmAccounts(db: HubDb, tenantId: string, p: PageParams): Promise<Paged<CrmAccount>> {
  const where = eq(crmAccount.tenantId, tenantId);
  const items = await db.select().from(crmAccount).where(where)
    .orderBy(desc(crmAccount.createdAt), desc(crmAccount.id))
    .limit(p.pageSize).offset(offsetOf(p));
  return { items, total: await countWhere(db, crmAccount, where), page: p.page, pageSize: p.pageSize };
}

export async function getCrmAccount(db: HubDb, tenantId: string, id: string): Promise<CrmAccount | null> {
  const rows = await db.select().from(crmAccount)
    .where(and(eq(crmAccount.tenantId, tenantId), eq(crmAccount.id, id)));
  return rows[0] ?? null;
}

export interface CrmAccountData {
  name: string;
  industry?: string | null | undefined;
  website?: string | null | undefined;
  phone?: string | null | undefined;
  notes?: string | null | undefined;
}

export async function createCrmAccount(db: HubDb, tenantId: string, data: CrmAccountData): Promise<CrmAccount> {
  const rows = await db.insert(crmAccount).values({
    tenantId,
    name: data.name,
    industry: data.industry ?? null,
    website: data.website ?? null,
    phone: data.phone ?? null,
    notes: data.notes ?? null,
  }).returning();
  const row = rows[0];
  if (!row) throw new Error('createCrmAccount: insert returned no rows');
  return row;
}

type AccountPatch = Patch<CrmAccountData>;

export async function updateCrmAccount(
  db: HubDb, tenantId: string, id: string, data: AccountPatch,
): Promise<Changed<CrmAccount> | null> {
  const before = await lockCrmAccount(db, tenantId, id);
  if (!before) return null;
  const patch: Partial<Pick<CrmAccount, 'name' | 'industry' | 'website' | 'phone' | 'notes'>> = {};
  if (data.name !== undefined && data.name !== before.name) patch.name = data.name;
  if (data.industry !== undefined && data.industry !== before.industry) patch.industry = data.industry;
  if (data.website !== undefined && data.website !== before.website) patch.website = data.website;
  if (data.phone !== undefined && data.phone !== before.phone) patch.phone = data.phone;
  if (data.notes !== undefined && data.notes !== before.notes) patch.notes = data.notes;
  if (Object.keys(patch).length === 0) return { before, after: before };
  const rows = await db.update(crmAccount).set({ ...patch, updatedAt: new Date() })
    .where(and(eq(crmAccount.tenantId, tenantId), eq(crmAccount.id, id))).returning();
  const after = rows[0];
  if (!after) return null;
  return { before, after };
}

// ── contacts ─────────────────────────────────────────────────────────────────

export interface ContactFilters { accountId?: string | undefined; search?: string | undefined }

export async function listCrmContacts(
  db: HubDb, tenantId: string, filters: ContactFilters, p: PageParams,
): Promise<Paged<CrmContact>> {
  const conds: SQL[] = [eq(crmContact.tenantId, tenantId)];
  if (filters.accountId) conds.push(eq(crmContact.accountId, filters.accountId));
  if (filters.search) {
    const like = `%${escapeLike(filters.search)}%`;
    const match = or(
      ilike(crmContact.firstName, like), ilike(crmContact.lastName, like), ilike(crmContact.email, like),
      // "First Last" full-name search
      sql`(${crmContact.firstName} || ' ' || ${crmContact.lastName}) ILIKE ${like}`,
    );
    if (match) conds.push(match);
  }
  const where = and(...conds);
  const items = await db.select().from(crmContact).where(where)
    .orderBy(desc(crmContact.createdAt), desc(crmContact.id))
    .limit(p.pageSize).offset(offsetOf(p));
  return { items, total: await countWhere(db, crmContact, where), page: p.page, pageSize: p.pageSize };
}

export async function getCrmContact(db: HubDb, tenantId: string, id: string): Promise<CrmContact | null> {
  const rows = await db.select().from(crmContact)
    .where(and(eq(crmContact.tenantId, tenantId), eq(crmContact.id, id)));
  return rows[0] ?? null;
}

export interface CrmContactData {
  firstName: string;
  lastName: string;
  email?: string | null | undefined;
  phone?: string | null | undefined;
  jobTitle?: string | null | undefined;
  accountId?: string | null | undefined;
}

export async function createCrmContact(db: HubDb, tenantId: string, data: CrmContactData): Promise<CrmContact> {
  if (data.accountId) await assertAccountInTenant(db, tenantId, data.accountId);
  const rows = await db.insert(crmContact).values({
    tenantId,
    firstName: data.firstName,
    lastName: data.lastName,
    email: data.email ?? null,
    phone: data.phone ?? null,
    jobTitle: data.jobTitle ?? null,
    accountId: data.accountId ?? null,
  }).returning();
  const row = rows[0];
  if (!row) throw new Error('createCrmContact: insert returned no rows');
  return row;
}

export async function updateCrmContact(
  db: HubDb, tenantId: string, id: string, data: Patch<CrmContactData>,
): Promise<Changed<CrmContact> | null> {
  const before = await lockCrmContact(db, tenantId, id);
  if (!before) return null;
  if (data.accountId) await assertAccountInTenant(db, tenantId, data.accountId);
  const patch: Partial<Pick<CrmContact, 'firstName' | 'lastName' | 'email' | 'phone' | 'jobTitle' | 'accountId'>> = {};
  if (data.firstName !== undefined && data.firstName !== before.firstName) patch.firstName = data.firstName;
  if (data.lastName !== undefined && data.lastName !== before.lastName) patch.lastName = data.lastName;
  if (data.email !== undefined && data.email !== before.email) patch.email = data.email;
  if (data.phone !== undefined && data.phone !== before.phone) patch.phone = data.phone;
  if (data.jobTitle !== undefined && data.jobTitle !== before.jobTitle) patch.jobTitle = data.jobTitle;
  if (data.accountId !== undefined && data.accountId !== before.accountId) patch.accountId = data.accountId;
  if (Object.keys(patch).length === 0) return { before, after: before };
  const rows = await db.update(crmContact).set({ ...patch, updatedAt: new Date() })
    .where(and(eq(crmContact.tenantId, tenantId), eq(crmContact.id, id))).returning();
  const after = rows[0];
  if (!after) return null;
  return { before, after };
}

// ── deals ────────────────────────────────────────────────────────────────────

export interface DealFilters { stage?: CrmDealStage | undefined; accountId?: string | undefined }

export async function listCrmDeals(
  db: HubDb, tenantId: string, filters: DealFilters, p: PageParams,
): Promise<Paged<CrmDeal>> {
  const conds: SQL[] = [eq(crmDeal.tenantId, tenantId)];
  if (filters.stage) conds.push(eq(crmDeal.stage, filters.stage));
  if (filters.accountId) conds.push(eq(crmDeal.accountId, filters.accountId));
  const where = and(...conds);
  const items = await db.select().from(crmDeal).where(where)
    .orderBy(desc(crmDeal.createdAt), desc(crmDeal.id))
    .limit(p.pageSize).offset(offsetOf(p));
  return { items, total: await countWhere(db, crmDeal, where), page: p.page, pageSize: p.pageSize };
}

export async function getCrmDeal(db: HubDb, tenantId: string, id: string): Promise<CrmDeal | null> {
  const rows = await db.select().from(crmDeal)
    .where(and(eq(crmDeal.tenantId, tenantId), eq(crmDeal.id, id)));
  return rows[0] ?? null;
}

export interface CrmDealData {
  title: string;
  accountId: string;
  contactId?: string | null | undefined;
  stage: CrmDealStage;
  amount: string;
  currency: string;
  expectedCloseDate?: string | null | undefined;
}

export async function createCrmDeal(db: HubDb, tenantId: string, data: CrmDealData): Promise<CrmDeal> {
  await assertAccountInTenant(db, tenantId, data.accountId);
  if (data.contactId) await assertContactInTenant(db, tenantId, data.contactId);
  const rows = await db.insert(crmDeal).values({
    tenantId,
    title: data.title,
    accountId: data.accountId,
    contactId: data.contactId ?? null,
    stage: data.stage,
    amount: normalizeAmount(data.amount),
    currency: data.currency,
    expectedCloseDate: data.expectedCloseDate ?? null,
  }).returning();
  const row = rows[0];
  if (!row) throw new Error('createCrmDeal: insert returned no rows');
  return row;
}

export async function updateCrmDeal(
  db: HubDb, tenantId: string, id: string, data: Patch<CrmDealData>,
): Promise<Changed<CrmDeal> | null> {
  const before = await lockCrmDeal(db, tenantId, id);
  if (!before) return null;
  if (data.accountId) await assertAccountInTenant(db, tenantId, data.accountId);
  if (data.contactId) await assertContactInTenant(db, tenantId, data.contactId);
  const patch: Partial<Pick<CrmDeal, 'title' | 'accountId' | 'contactId' | 'stage' | 'amount' | 'currency' | 'expectedCloseDate'>> = {};
  if (data.title !== undefined && data.title !== before.title) patch.title = data.title;
  if (data.accountId !== undefined && data.accountId !== before.accountId) patch.accountId = data.accountId;
  if (data.contactId !== undefined && data.contactId !== before.contactId) patch.contactId = data.contactId;
  if (data.stage !== undefined && data.stage !== before.stage) patch.stage = data.stage;
  if (data.amount !== undefined && normalizeAmount(data.amount) !== before.amount) patch.amount = normalizeAmount(data.amount);
  if (data.currency !== undefined && data.currency !== before.currency) patch.currency = data.currency;
  if (data.expectedCloseDate !== undefined && data.expectedCloseDate !== before.expectedCloseDate) {
    patch.expectedCloseDate = data.expectedCloseDate;
  }
  if (Object.keys(patch).length === 0) return { before, after: before };
  const rows = await db.update(crmDeal).set({ ...patch, updatedAt: new Date() })
    .where(and(eq(crmDeal.tenantId, tenantId), eq(crmDeal.id, id))).returning();
  const after = rows[0];
  if (!after) return null;
  return { before, after };
}
