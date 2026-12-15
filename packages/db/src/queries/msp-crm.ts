import { and, asc, desc, eq } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { mspContract, mspQuote, mspQuoteLine, mspSettings } from '../schema/msp-crm.js';
import type { MspContract, MspPricingMode, MspQuote, MspQuoteLine, MspQuoteStatus, MspSettings, MspSlaMode } from '../schema/msp-crm.js';

export interface MspListFilters { limit?: number; offset?: number }

function pagination(filters: MspListFilters): { limit: number; offset: number } {
  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
    throw new RangeError('Invalid MSP list pagination');
  }
  return { limit, offset };
}

export async function getMspSettings(db: HubDb, tenantId: string): Promise<MspSettings | null> {
  const rows = await db.select().from(mspSettings).where(eq(mspSettings.tenantId, tenantId)).limit(1);
  return rows[0] ?? null;
}

export async function getMspSettingsForUpdate(db: HubDb, tenantId: string): Promise<MspSettings | null> {
  const rows = await db.select().from(mspSettings).where(eq(mspSettings.tenantId, tenantId)).limit(1).for('update');
  return rows[0] ?? null;
}

export async function setMspCurrency(db: HubDb, tenantId: string, currency: string): Promise<MspSettings> {
  const rows = await db.insert(mspSettings).values({ tenantId, currency }).onConflictDoUpdate({
    target: mspSettings.tenantId, set: { currency, updatedAt: new Date() },
  }).returning();
  if (!rows[0]) throw new Error('setMspCurrency: update returned no row');
  return rows[0];
}

export interface MspContractFields {
  accountId: string;
  title: string;
  notes?: string | null;
  startsAt?: Date | null;
  renewsAt?: Date | null;
  slaMode: MspSlaMode;
  responseLowMinutes?: number | null;
  responseMediumMinutes?: number | null;
  responseHighMinutes?: number | null;
  responseCriticalMinutes?: number | null;
}

export async function listMspContracts(db: HubDb, tenantId: string, filters: MspListFilters = {}): Promise<MspContract[]> {
  const { limit, offset } = pagination(filters);
  return db.select().from(mspContract).where(eq(mspContract.tenantId, tenantId))
    .orderBy(desc(mspContract.createdAt), desc(mspContract.id)).limit(limit).offset(offset);
}

export async function listMspContractOptions(db: HubDb, tenantId: string): Promise<Array<{ id: string; title: string; accountId: string }>> {
  return db.select({ id: mspContract.id, title: mspContract.title, accountId: mspContract.accountId })
    .from(mspContract).where(eq(mspContract.tenantId, tenantId))
    .orderBy(asc(mspContract.title), asc(mspContract.id));
}

export async function getMspContract(db: HubDb, tenantId: string, id: string): Promise<MspContract | null> {
  const rows = await db.select().from(mspContract)
    .where(and(eq(mspContract.tenantId, tenantId), eq(mspContract.id, id))).limit(1);
  return rows[0] ?? null;
}

export async function createMspContract(db: HubDb, tenantId: string, fields: MspContractFields): Promise<MspContract> {
  const rows = await db.insert(mspContract).values({ tenantId, ...fields }).returning();
  if (!rows[0]) throw new Error('createMspContract: insert returned no row');
  return rows[0];
}

export async function updateMspContract(db: HubDb, tenantId: string, id: string, fields: Partial<MspContractFields>): Promise<MspContract | null> {
  const rows = await db.update(mspContract).set({ ...fields, updatedAt: new Date() })
    .where(and(eq(mspContract.tenantId, tenantId), eq(mspContract.id, id))).returning();
  return rows[0] ?? null;
}

export interface MspQuoteFields {
  accountId: string;
  title: string;
  notes?: string | null;
  currency: string;
  status?: MspQuoteStatus;
  pricingMode: MspPricingMode;
  totalMinor: string;
}

export async function listMspQuotes(db: HubDb, tenantId: string, filters: MspListFilters = {}): Promise<MspQuote[]> {
  const { limit, offset } = pagination(filters);
  return db.select().from(mspQuote).where(eq(mspQuote.tenantId, tenantId))
    .orderBy(desc(mspQuote.createdAt), desc(mspQuote.id)).limit(limit).offset(offset);
}

export async function getMspQuote(db: HubDb, tenantId: string, id: string): Promise<MspQuote | null> {
  const rows = await db.select().from(mspQuote)
    .where(and(eq(mspQuote.tenantId, tenantId), eq(mspQuote.id, id))).limit(1);
  return rows[0] ?? null;
}

/** Lock the quote while validating status transitions and replacing its lines. */
export async function getMspQuoteForUpdate(db: HubDb, tenantId: string, id: string): Promise<MspQuote | null> {
  const rows = await db.select().from(mspQuote)
    .where(and(eq(mspQuote.tenantId, tenantId), eq(mspQuote.id, id))).limit(1).for('update');
  return rows[0] ?? null;
}

export async function listMspQuoteLines(db: HubDb, tenantId: string, quoteId: string): Promise<MspQuoteLine[]> {
  return db.select().from(mspQuoteLine)
    .where(and(eq(mspQuoteLine.tenantId, tenantId), eq(mspQuoteLine.quoteId, quoteId)))
    .orderBy(asc(mspQuoteLine.position));
}

export interface MspQuoteLineFields {
  position: number;
  description: string;
  quantity: string;
  unitPriceMinor: string;
  lineTotalMinor: string;
}

export async function replaceMspQuoteLines(db: HubDb, tenantId: string, quoteId: string, lines: readonly MspQuoteLineFields[]): Promise<void> {
  await db.delete(mspQuoteLine)
    .where(and(eq(mspQuoteLine.tenantId, tenantId), eq(mspQuoteLine.quoteId, quoteId)));
  if (lines.length > 0) {
    await db.insert(mspQuoteLine).values(lines.map((line) => ({ ...line, tenantId, quoteId })));
  }
}

export async function createMspQuote(db: HubDb, tenantId: string, fields: MspQuoteFields): Promise<MspQuote> {
  const rows = await db.insert(mspQuote).values({ tenantId, ...fields, status: 'draft' }).returning();
  if (!rows[0]) throw new Error('createMspQuote: insert returned no row');
  return rows[0];
}

export async function updateMspQuote(db: HubDb, tenantId: string, id: string, fields: {
  title?: string; notes?: string | null; status?: MspQuoteStatus; pricingMode?: MspPricingMode; totalMinor?: string;
}): Promise<MspQuote | null> {
  const rows = await db.update(mspQuote).set({ ...fields, updatedAt: new Date() })
    .where(and(eq(mspQuote.tenantId, tenantId), eq(mspQuote.id, id))).returning();
  return rows[0] ?? null;
}
