import { and, asc, desc, eq, ilike, lte, or } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { crmAccount, crmContact, crmDeal, crmTask } from '../schema/crm.js';
import type { CrmTask } from '../schema/crm.js';

export interface CreateCrmTaskData {
  tenantId: string;
  title: string;
  notes?: string | null;
  dueAt?: Date | null;
  completed?: boolean;
  dealId?: string | null;
}
export type UpdateCrmTaskData = Partial<Omit<CreateCrmTaskData, 'tenantId'>>;
export interface CrmTaskListFilters {
  query?: string;
  limit?: number;
  offset?: number;
  completed?: boolean;
  dueBefore?: Date;
}

function pagination(filters: CrmTaskListFilters): { limit: number; offset: number } {
  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('CRM list limit must be an integer between 1 and 100');
  if (!Number.isInteger(offset) || offset < 0) throw new RangeError('CRM list offset must be a non-negative integer');
  return { limit, offset };
}

function validateDueDate(date: Date | null | undefined): void {
  if (date !== null && date !== undefined && Number.isNaN(date.getTime())) throw new RangeError('CRM due date must be valid');
}

export async function listCrmTasks(db: HubDb, tenantId: string, filters: CrmTaskListFilters = {}): Promise<CrmTask[]> {
  const { limit, offset } = pagination(filters);
  validateDueDate(filters.dueBefore);
  const conditions = [eq(crmTask.tenantId, tenantId)];
  const search = filters.query?.trim();
  if (search) {
    const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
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
    tenantId: data.tenantId, title: data.title, notes: data.notes ?? null,
    dueAt: data.dueAt ?? null, completed: data.completed ?? false, dealId: data.dealId ?? null,
  }).returning();
  if (!rows[0]) throw new Error('createCrmTask: insert returned no row');
  return rows[0];
}

export async function updateCrmTask(db: HubDb, tenantId: string, id: string, patch: UpdateCrmTaskData): Promise<CrmTask | null> {
  validateDueDate(patch.dueAt);
  const update: UpdateCrmTaskData & { updatedAt: Date } = { updatedAt: new Date() };
  if (patch.title !== undefined) update.title = patch.title;
  if (patch.notes !== undefined) update.notes = patch.notes;
  if (patch.dueAt !== undefined) update.dueAt = patch.dueAt;
  if (patch.completed !== undefined) update.completed = patch.completed;
  if (patch.dealId !== undefined) update.dealId = patch.dealId;
  const rows = await db.update(crmTask).set(update)
    .where(and(eq(crmTask.tenantId, tenantId), eq(crmTask.id, id))).returning();
  return rows[0] ?? null;
}

export async function listCrmAccountOptions(db: HubDb, tenantId: string): Promise<Array<{ id: string; name: string }>> {
  return db.select({ id: crmAccount.id, name: crmAccount.name }).from(crmAccount)
    .where(eq(crmAccount.tenantId, tenantId)).orderBy(asc(crmAccount.name), asc(crmAccount.id));
}

export async function listCrmContactOptions(db: HubDb, tenantId: string): Promise<Array<{ id: string; name: string }>> {
  return db.select({ id: crmContact.id, name: crmContact.name }).from(crmContact)
    .where(eq(crmContact.tenantId, tenantId)).orderBy(asc(crmContact.name), asc(crmContact.id));
}

export async function listCrmDealOptions(db: HubDb, tenantId: string): Promise<Array<{ id: string; title: string }>> {
  return db.select({ id: crmDeal.id, title: crmDeal.title }).from(crmDeal)
    .where(eq(crmDeal.tenantId, tenantId)).orderBy(asc(crmDeal.title), asc(crmDeal.id));
}
