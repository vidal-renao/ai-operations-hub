import { and, asc, desc, eq, ilike, lte, or } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { crmAccount, crmContact, crmDeal, crmTask } from '../schema/crm.js';
import type { CrmAccount, CrmContact, CrmDeal, CrmTask, CrmDealStage } from '../schema/crm.js';

export interface CrmListFilters {
  query?: string;
  limit?: number;
  offset?: number;
}
export interface CreateCrmAccountData {
  tenantId: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
}
export interface CreateCrmContactData {
  tenantId: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
  accountId?: string | null;
}
export type UpdateCrmAccountData = Partial<Omit<CreateCrmAccountData, 'tenantId'>>;
export type UpdateCrmContactData = Partial<Omit<CreateCrmContactData, 'tenantId'>>;

function pagination(filters: CrmListFilters): { limit: number; offset: number } {
  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError('CRM list limit must be an integer between 1 and 100');
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new RangeError('CRM list offset must be a non-negative integer');
  }
  return { limit, offset };
}

/** Escape ILIKE wildcards so a text search has literal substring semantics. */
function searchPattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`;
}

// Callers use withTenant(); explicit tenant predicates also protect privileged callers.
export async function listCrmAccounts(
  db: HubDb,
  tenantId: string,
  filters: CrmListFilters = {},
): Promise<CrmAccount[]> {
  const { limit, offset } = pagination(filters);
  const search = filters.query?.trim();
  const conditions = [eq(crmAccount.tenantId, tenantId)];
  if (search) {
    const pattern = searchPattern(search);
    conditions.push(or(
      ilike(crmAccount.name, pattern),
      ilike(crmAccount.email, pattern),
      ilike(crmAccount.phone, pattern),
    )!);
  }
  return db.select().from(crmAccount)
    .where(and(...conditions))
    .orderBy(desc(crmAccount.createdAt), desc(crmAccount.id))
    .limit(limit).offset(offset);
}

export async function listCrmContacts(
  db: HubDb,
  tenantId: string,
  filters: CrmListFilters = {},
): Promise<CrmContact[]> {
  const { limit, offset } = pagination(filters);
  const search = filters.query?.trim();
  const conditions = [eq(crmContact.tenantId, tenantId)];
  if (search) {
    const pattern = searchPattern(search);
    conditions.push(or(
      ilike(crmContact.name, pattern),
      ilike(crmContact.email, pattern),
      ilike(crmContact.phone, pattern),
    )!);
  }
  return db.select().from(crmContact)
    .where(and(...conditions))
    .orderBy(desc(crmContact.createdAt), desc(crmContact.id))
    .limit(limit).offset(offset);
}

/** Complete account association choices without exposing contact details. */
export async function listCrmAccountOptions(db: HubDb, tenantId: string): Promise<Array<{ id: string; name: string }>> {
  return db.select({ id: crmAccount.id, name: crmAccount.name }).from(crmAccount)
    .where(eq(crmAccount.tenantId, tenantId))
    .orderBy(asc(crmAccount.name), asc(crmAccount.id));
}

export async function getCrmAccount(db: HubDb, tenantId: string, id: string): Promise<CrmAccount | null> {
  const rows = await db.select().from(crmAccount)
    .where(and(eq(crmAccount.tenantId, tenantId), eq(crmAccount.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function getCrmContact(db: HubDb, tenantId: string, id: string): Promise<CrmContact | null> {
  const rows = await db.select().from(crmContact)
    .where(and(eq(crmContact.tenantId, tenantId), eq(crmContact.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function createCrmAccount(db: HubDb, data: CreateCrmAccountData): Promise<CrmAccount> {
  const rows = await db.insert(crmAccount).values({
    tenantId: data.tenantId,
    name: data.name,
    email: data.email ?? null,
    phone: data.phone ?? null,
    notes: data.notes ?? null,
  }).returning();
  if (!rows[0]) throw new Error('createCrmAccount: insert returned no row');
  return rows[0];
}

export async function createCrmContact(db: HubDb, data: CreateCrmContactData): Promise<CrmContact> {
  const rows = await db.insert(crmContact).values({
    tenantId: data.tenantId,
    firstName: data.firstName,
    lastName: data.lastName,
    name: `${data.firstName} ${data.lastName}`.trim(),
    email: data.email ?? null,
    phone: data.phone ?? null,
    notes: data.notes ?? null,
    accountId: data.accountId ?? null,
  }).returning();
  if (!rows[0]) throw new Error('createCrmContact: insert returned no row');
  return rows[0];
}

function accountUpdate(patch: UpdateCrmAccountData): UpdateCrmAccountData & { updatedAt: Date } {
  const update: UpdateCrmAccountData & { updatedAt: Date } = { updatedAt: new Date() };
  if (patch.name !== undefined) update.name = patch.name;
  if (patch.email !== undefined) update.email = patch.email;
  if (patch.phone !== undefined) update.phone = patch.phone;
  if (patch.notes !== undefined) update.notes = patch.notes;
  return update;
}

export async function updateCrmAccount(
  db: HubDb,
  tenantId: string,
  id: string,
  patch: UpdateCrmAccountData,
): Promise<CrmAccount | null> {
  const rows = await db.update(crmAccount).set(accountUpdate(patch))
    .where(and(eq(crmAccount.tenantId, tenantId), eq(crmAccount.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function updateCrmContact(
  db: HubDb,
  tenantId: string,
  id: string,
  patch: UpdateCrmContactData,
): Promise<CrmContact | null> {
  const current = await getCrmContact(db, tenantId, id);
  if (!current) return null;
  const update: UpdateCrmContactData & { name?: string; updatedAt: Date } = { updatedAt: new Date() };
  if (patch.firstName !== undefined) update.firstName = patch.firstName;
  if (patch.lastName !== undefined) update.lastName = patch.lastName;
  if (patch.firstName !== undefined || patch.lastName !== undefined) {
    update.name = `${patch.firstName ?? current.firstName} ${patch.lastName ?? current.lastName}`.trim();
  }
  if (patch.email !== undefined) update.email = patch.email;
  if (patch.phone !== undefined) update.phone = patch.phone;
  if (patch.notes !== undefined) update.notes = patch.notes;
  if (patch.accountId !== undefined) update.accountId = patch.accountId;
  const rows = await db.update(crmContact).set(update)
    .where(and(eq(crmContact.tenantId, tenantId), eq(crmContact.id, id)))
    .returning();
  return rows[0] ?? null;
}

export interface CreateCrmDealData {
  tenantId: string;
  title: string;
  notes?: string | null;
  accountId: string;
  contactId?: string | null;
  stage: CrmDealStage;
  amount: string;
  currency: string;
}
export type UpdateCrmDealData = Partial<Omit<CreateCrmDealData, 'tenantId'>>;
export interface CreateCrmTaskData {
  tenantId: string;
  title: string;
  notes?: string | null;
  dueAt?: Date | null;
  completed?: boolean;
  dealId?: string | null;
}
export type UpdateCrmTaskData = Partial<Omit<CreateCrmTaskData, 'tenantId'>>;
export interface CrmTaskListFilters extends CrmListFilters {
  completed?: boolean;
  dueBefore?: Date;
}

/** Opportunities retain the commercial fields used by the original CRM. */
export async function listCrmDeals(db: HubDb, tenantId: string, filters: CrmListFilters = {}): Promise<CrmDeal[]> {
  const { limit, offset } = pagination(filters);
  const conditions = [eq(crmDeal.tenantId, tenantId)];
  const search = filters.query?.trim();
  if (search) {
    const pattern = searchPattern(search);
    conditions.push(or(ilike(crmDeal.title, pattern), ilike(crmDeal.notes, pattern))!);
  }
  return db.select().from(crmDeal).where(and(...conditions))
    .orderBy(desc(crmDeal.createdAt), desc(crmDeal.id)).limit(limit).offset(offset);
}

export async function getCrmDeal(db: HubDb, tenantId: string, id: string): Promise<CrmDeal | null> {
  const rows = await db.select().from(crmDeal)
    .where(and(eq(crmDeal.tenantId, tenantId), eq(crmDeal.id, id))).limit(1);
  return rows[0] ?? null;
}

export async function createCrmDeal(db: HubDb, data: CreateCrmDealData): Promise<CrmDeal> {
  const rows = await db.insert(crmDeal).values({
    tenantId: data.tenantId,
    title: data.title,
    notes: data.notes ?? null,
    accountId: data.accountId,
    contactId: data.contactId ?? null,
    stage: data.stage,
    amount: data.amount,
    currency: data.currency,
  }).returning();
  if (!rows[0]) throw new Error('createCrmDeal: insert returned no row');
  return rows[0];
}

function titleUpdate(patch: { title?: string; notes?: string | null }): { title?: string; notes?: string | null; updatedAt: Date } {
  const update: { title?: string; notes?: string | null; updatedAt: Date } = { updatedAt: new Date() };
  if (patch.title !== undefined) update.title = patch.title;
  if (patch.notes !== undefined) update.notes = patch.notes;
  return update;
}

export async function updateCrmDeal(db: HubDb, tenantId: string, id: string, patch: UpdateCrmDealData): Promise<CrmDeal | null> {
  const update: UpdateCrmDealData & { updatedAt: Date } = titleUpdate(patch);
  if (patch.accountId !== undefined) update.accountId = patch.accountId;
  if (patch.contactId !== undefined) update.contactId = patch.contactId;
  if (patch.stage !== undefined) update.stage = patch.stage;
  if (patch.amount !== undefined) update.amount = patch.amount;
  if (patch.currency !== undefined) update.currency = patch.currency;
  const rows = await db.update(crmDeal).set(update)
    .where(and(eq(crmDeal.tenantId, tenantId), eq(crmDeal.id, id))).returning();
  return rows[0] ?? null;
}

function validateDueDate(date: Date | null | undefined): void {
  if (date !== null && date !== undefined && Number.isNaN(date.getTime())) {
    throw new RangeError('CRM due date must be valid');
  }
}

export async function listCrmTasks(db: HubDb, tenantId: string, filters: CrmTaskListFilters = {}): Promise<CrmTask[]> {
  const { limit, offset } = pagination(filters);
  validateDueDate(filters.dueBefore);
  const conditions = [eq(crmTask.tenantId, tenantId)];
  const search = filters.query?.trim();
  if (search) {
    const pattern = searchPattern(search);
    conditions.push(or(ilike(crmTask.title, pattern), ilike(crmTask.notes, pattern))!);
  }
  if (filters.completed !== undefined) conditions.push(eq(crmTask.completed, filters.completed));
  if (filters.dueBefore !== undefined) conditions.push(lte(crmTask.dueAt, filters.dueBefore));
  return db.select().from(crmTask).where(and(...conditions))
    .orderBy(desc(crmTask.createdAt), desc(crmTask.id)).limit(limit).offset(offset);
}

export async function getCrmTask(db: HubDb, tenantId: string, id: string): Promise<CrmTask | null> {
  const rows = await db.select().from(crmTask)
    .where(and(eq(crmTask.tenantId, tenantId), eq(crmTask.id, id))).limit(1);
  return rows[0] ?? null;
}

export async function createCrmTask(db: HubDb, data: CreateCrmTaskData): Promise<CrmTask> {
  validateDueDate(data.dueAt);
  const rows = await db.insert(crmTask).values({
    tenantId: data.tenantId,
    title: data.title,
    notes: data.notes ?? null,
    dueAt: data.dueAt ?? null,
    completed: data.completed ?? false,
    dealId: data.dealId ?? null,
  }).returning();
  if (!rows[0]) throw new Error('createCrmTask: insert returned no row');
  return rows[0];
}

export async function updateCrmTask(db: HubDb, tenantId: string, id: string, patch: UpdateCrmTaskData): Promise<CrmTask | null> {
  validateDueDate(patch.dueAt);
  const update: UpdateCrmTaskData & { updatedAt: Date } = titleUpdate(patch);
  if (patch.dueAt !== undefined) update.dueAt = patch.dueAt;
  if (patch.completed !== undefined) update.completed = patch.completed;
  if (patch.dealId !== undefined) update.dealId = patch.dealId;
  const rows = await db.update(crmTask).set(update)
    .where(and(eq(crmTask.tenantId, tenantId), eq(crmTask.id, id))).returning();
  return rows[0] ?? null;
}

export async function listCrmContactOptions(db: HubDb, tenantId: string): Promise<Array<{ id: string; name: string }>> {
  return db.select({ id: crmContact.id, name: crmContact.name }).from(crmContact)
    .where(eq(crmContact.tenantId, tenantId)).orderBy(asc(crmContact.name), asc(crmContact.id));
}

export async function listCrmDealOptions(db: HubDb, tenantId: string): Promise<Array<{ id: string; title: string }>> {
  return db.select({ id: crmDeal.id, title: crmDeal.title }).from(crmDeal)
    .where(eq(crmDeal.tenantId, tenantId)).orderBy(asc(crmDeal.title), asc(crmDeal.id));
}
