import { and, asc, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import {
  realEstateSettings,
  realEstateProperty,
  realEstateProspect,
  realEstateVisit,
  realEstateOffer,
  realEstateOperation,
} from '../schema/real-estate.js';
import type {
  RealEstateSettings,
  RealEstateProperty,
  RealEstateProspect,
  RealEstateVisit,
  RealEstateOffer,
  RealEstateOperation,
} from '../schema/real-estate.js';

export interface RealEstateListFilters {
  query?: string;
  limit?: number;
  offset?: number;
  propertyId?: string;
  contactId?: string;
  startsAfter?: Date;
  startsBefore?: Date;
}
export interface RealEstatePropertyFilters extends RealEstateListFilters {
  currency?: string;
  minPriceMinor?: string;
  maxPriceMinor?: string;
  location?: string;
  propertyType?: string;
  minBedrooms?: number;
}

export interface RealEstateOfferFilters extends RealEstateListFilters {
  status?: RealEstateOffer['status'];
}
export interface RealEstateOperationFilters extends RealEstateListFilters {
  status?: RealEstateOperation['status'];
}

function page(filters: RealEstateListFilters): { limit: number; offset: number } {
  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isInteger(offset) ||
    offset < 0
  ) {
    throw new RangeError('Invalid real estate pagination');
  }
  return { limit, offset };
}
function pattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`;
}
function selectedFields<T extends object>(source: T, fields: readonly (keyof T)[]): Partial<T> {
  const selected: Partial<T> = {};
  for (const field of fields) {
    if (source[field] !== undefined) selected[field] = source[field];
  }
  return selected;
}

export async function getRealEstateSettings(
  db: HubDb,
  tenantId: string,
): Promise<RealEstateSettings | null> {
  const rows = await db
    .select()
    .from(realEstateSettings)
    .where(eq(realEstateSettings.tenantId, tenantId))
    .limit(1);
  return rows[0] ?? null;
}
export async function getRealEstateSettingsForUpdate(
  db: HubDb,
  tenantId: string,
): Promise<RealEstateSettings | null> {
  const rows = await db
    .select()
    .from(realEstateSettings)
    .where(eq(realEstateSettings.tenantId, tenantId))
    .for('update')
    .limit(1);
  return rows[0] ?? null;
}
export async function setRealEstateCurrency(
  db: HubDb,
  tenantId: string,
  currency: string,
): Promise<RealEstateSettings> {
  const rows = await db
    .insert(realEstateSettings)
    .values({ tenantId, currency })
    .onConflictDoUpdate({
      target: realEstateSettings.tenantId,
      set: { currency, updatedAt: new Date() },
    })
    .returning();
  if (!rows[0]) throw new Error('setRealEstateCurrency: no row returned');
  return rows[0];
}

export interface CreateRealEstatePropertyData {
  tenantId: string;
  title: string;
  address?: string | null;
  propertyType?: string | null;
  bedrooms?: number | null;
  notes?: string | null;
  ownerContactId?: string | null;
  priceMinor?: string | null;
  currency?: string | null;
}
export type UpdateRealEstatePropertyData = Partial<Omit<CreateRealEstatePropertyData, 'tenantId'>>;

export interface CreateRealEstateProspectData {
  tenantId: string;
  contactId: string;
  location?: string | null;
  propertyType?: string | null;
  minBedrooms?: number | null;
  budgetMinMinor?: string | null;
  budgetMaxMinor?: string | null;
  currency?: string | null;
  notes?: string | null;
}
export type UpdateRealEstateProspectData = Partial<Omit<CreateRealEstateProspectData, 'tenantId'>>;

export interface CreateRealEstateVisitData {
  tenantId: string;
  propertyId: string;
  contactId: string;
  startsAt: Date;
  notes?: string | null;
}
export type UpdateRealEstateVisitData = Partial<Omit<CreateRealEstateVisitData, 'tenantId'>>;

export interface CreateRealEstateOfferData {
  tenantId: string;
  propertyId: string;
  contactId: string;
  amountMinor: string;
  currency: string;
  status: 'registered' | 'accepted' | 'rejected';
  notes?: string | null;
}
export type UpdateRealEstateOfferData = Partial<Omit<CreateRealEstateOfferData, 'tenantId'>>;

export interface CreateRealEstateOperationData {
  tenantId: string;
  propertyId: string;
  contactId?: string | null;
  offerId?: string | null;
  status: 'open' | 'closed' | 'cancelled';
  notes?: string | null;
}
export type UpdateRealEstateOperationData = Partial<
  Omit<CreateRealEstateOperationData, 'tenantId'>
>;

export async function listRealEstateProperties(
  db: HubDb,
  tenantId: string,
  filters: RealEstatePropertyFilters = {},
): Promise<RealEstateProperty[]> {
  const { limit, offset } = page(filters);
  const conditions = [eq(realEstateProperty.tenantId, tenantId)];
  if (filters.query?.trim()) {
    const search = pattern(filters.query.trim());
    conditions.push(
      or(
        ilike(realEstateProperty.title, search),
        ilike(realEstateProperty.address, search),
        ilike(realEstateProperty.propertyType, search),
        ilike(realEstateProperty.notes, search),
      )!,
    );
  }
  if (filters.location)
    conditions.push(ilike(realEstateProperty.address, pattern(filters.location)));
  if (filters.propertyType)
    conditions.push(ilike(realEstateProperty.propertyType, pattern(filters.propertyType)));
  if (filters.minBedrooms !== undefined)
    conditions.push(gte(realEstateProperty.bedrooms, filters.minBedrooms));
  if (filters.currency) conditions.push(eq(realEstateProperty.currency, filters.currency));
  if (filters.minPriceMinor !== undefined || filters.maxPriceMinor !== undefined) {
    if (!filters.currency) throw new RangeError('Currency is required for a monetary search');
  }
  if (filters.minPriceMinor !== undefined) {
    if (!/^(0|[1-9][0-9]{0,19})$/.test(filters.minPriceMinor))
      throw new RangeError('Invalid minor-unit amount');
    conditions.push(gte(sql`${realEstateProperty.priceMinor}::numeric`, filters.minPriceMinor));
  }
  if (filters.maxPriceMinor !== undefined) {
    if (!/^(0|[1-9][0-9]{0,19})$/.test(filters.maxPriceMinor))
      throw new RangeError('Invalid minor-unit amount');
    conditions.push(lte(sql`${realEstateProperty.priceMinor}::numeric`, filters.maxPriceMinor));
  }
  return db
    .select()
    .from(realEstateProperty)
    .where(and(...conditions))
    .orderBy(desc(realEstateProperty.createdAt), desc(realEstateProperty.id))
    .limit(limit)
    .offset(offset);
}

export async function getRealEstateProperty(
  db: HubDb,
  tenantId: string,
  id: string,
): Promise<RealEstateProperty | null> {
  const rows = await db
    .select()
    .from(realEstateProperty)
    .where(and(eq(realEstateProperty.tenantId, tenantId), eq(realEstateProperty.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function getRealEstatePropertyForUpdate(
  db: HubDb,
  tenantId: string,
  id: string,
): Promise<RealEstateProperty | null> {
  const rows = await db
    .select()
    .from(realEstateProperty)
    .where(and(eq(realEstateProperty.tenantId, tenantId), eq(realEstateProperty.id, id)))
    .for('update')
    .limit(1);
  return rows[0] ?? null;
}

export async function createRealEstateProperty(
  db: HubDb,
  data: CreateRealEstatePropertyData,
): Promise<RealEstateProperty> {
  const rows = await db
    .insert(realEstateProperty)
    .values({
      tenantId: data.tenantId,
      title: data.title,
      address: data.address ?? null,
      propertyType: data.propertyType ?? null,
      bedrooms: data.bedrooms ?? null,
      notes: data.notes ?? null,
      ownerContactId: data.ownerContactId ?? null,
      priceMinor: data.priceMinor ?? null,
      currency: data.currency ?? null,
    })
    .returning();
  if (!rows[0]) throw new Error('createRealEstateProperty: no row returned');
  return rows[0];
}

export async function updateRealEstateProperty(
  db: HubDb,
  tenantId: string,
  id: string,
  patch: UpdateRealEstatePropertyData,
): Promise<RealEstateProperty | null> {
  const changes = selectedFields(patch, [
    'title',
    'address',
    'propertyType',
    'bedrooms',
    'notes',
    'ownerContactId',
    'priceMinor',
    'currency',
  ]);
  const rows = await db
    .update(realEstateProperty)
    .set({ ...changes, updatedAt: new Date() })
    .where(and(eq(realEstateProperty.tenantId, tenantId), eq(realEstateProperty.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function listRealEstateProspects(
  db: HubDb,
  tenantId: string,
  filters: RealEstateListFilters = {},
): Promise<RealEstateProspect[]> {
  const { limit, offset } = page(filters);
  const conditions = [eq(realEstateProspect.tenantId, tenantId)];
  if (filters.query?.trim()) {
    const search = pattern(filters.query.trim());
    conditions.push(
      or(
        ilike(realEstateProspect.location, search),
        ilike(realEstateProspect.propertyType, search),
        ilike(realEstateProspect.notes, search),
      )!,
    );
  }
  if (filters.contactId) conditions.push(eq(realEstateProspect.contactId, filters.contactId));
  return db
    .select()
    .from(realEstateProspect)
    .where(and(...conditions))
    .orderBy(desc(realEstateProspect.createdAt), desc(realEstateProspect.id))
    .limit(limit)
    .offset(offset);
}

export async function getRealEstateProspect(
  db: HubDb,
  tenantId: string,
  id: string,
): Promise<RealEstateProspect | null> {
  const rows = await db
    .select()
    .from(realEstateProspect)
    .where(and(eq(realEstateProspect.tenantId, tenantId), eq(realEstateProspect.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function getRealEstateProspectForUpdate(
  db: HubDb,
  tenantId: string,
  id: string,
): Promise<RealEstateProspect | null> {
  const rows = await db
    .select()
    .from(realEstateProspect)
    .where(and(eq(realEstateProspect.tenantId, tenantId), eq(realEstateProspect.id, id)))
    .for('update')
    .limit(1);
  return rows[0] ?? null;
}

export async function createRealEstateProspect(
  db: HubDb,
  data: CreateRealEstateProspectData,
): Promise<RealEstateProspect> {
  const rows = await db
    .insert(realEstateProspect)
    .values({
      tenantId: data.tenantId,
      contactId: data.contactId,
      location: data.location ?? null,
      propertyType: data.propertyType ?? null,
      minBedrooms: data.minBedrooms ?? null,
      budgetMinMinor: data.budgetMinMinor ?? null,
      budgetMaxMinor: data.budgetMaxMinor ?? null,
      currency: data.currency ?? null,
      notes: data.notes ?? null,
    })
    .returning();
  if (!rows[0]) throw new Error('createRealEstateProspect: no row returned');
  return rows[0];
}

export async function updateRealEstateProspect(
  db: HubDb,
  tenantId: string,
  id: string,
  patch: UpdateRealEstateProspectData,
): Promise<RealEstateProspect | null> {
  const changes = selectedFields(patch, [
    'contactId',
    'location',
    'propertyType',
    'minBedrooms',
    'budgetMinMinor',
    'budgetMaxMinor',
    'currency',
    'notes',
  ]);
  const rows = await db
    .update(realEstateProspect)
    .set({ ...changes, updatedAt: new Date() })
    .where(and(eq(realEstateProspect.tenantId, tenantId), eq(realEstateProspect.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function listRealEstateVisits(
  db: HubDb,
  tenantId: string,
  filters: RealEstateListFilters = {},
): Promise<RealEstateVisit[]> {
  const { limit, offset } = page(filters);
  const conditions = [eq(realEstateVisit.tenantId, tenantId)];
  if (filters.query?.trim()) {
    const search = pattern(filters.query.trim());
    conditions.push(ilike(realEstateVisit.notes, search));
  }
  if (filters.propertyId) conditions.push(eq(realEstateVisit.propertyId, filters.propertyId));
  if (filters.contactId) conditions.push(eq(realEstateVisit.contactId, filters.contactId));
  if (filters.startsAfter) conditions.push(gte(realEstateVisit.startsAt, filters.startsAfter));
  if (filters.startsBefore) conditions.push(lte(realEstateVisit.startsAt, filters.startsBefore));
  return db
    .select()
    .from(realEstateVisit)
    .where(and(...conditions))
    .orderBy(desc(realEstateVisit.createdAt), desc(realEstateVisit.id))
    .limit(limit)
    .offset(offset);
}

export async function getRealEstateVisit(
  db: HubDb,
  tenantId: string,
  id: string,
): Promise<RealEstateVisit | null> {
  const rows = await db
    .select()
    .from(realEstateVisit)
    .where(and(eq(realEstateVisit.tenantId, tenantId), eq(realEstateVisit.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function getRealEstateVisitForUpdate(
  db: HubDb,
  tenantId: string,
  id: string,
): Promise<RealEstateVisit | null> {
  const rows = await db
    .select()
    .from(realEstateVisit)
    .where(and(eq(realEstateVisit.tenantId, tenantId), eq(realEstateVisit.id, id)))
    .for('update')
    .limit(1);
  return rows[0] ?? null;
}

export async function createRealEstateVisit(
  db: HubDb,
  data: CreateRealEstateVisitData,
): Promise<RealEstateVisit> {
  const rows = await db
    .insert(realEstateVisit)
    .values({
      tenantId: data.tenantId,
      propertyId: data.propertyId,
      contactId: data.contactId,
      startsAt: data.startsAt,
      notes: data.notes ?? null,
    })
    .returning();
  if (!rows[0]) throw new Error('createRealEstateVisit: no row returned');
  return rows[0];
}

export async function updateRealEstateVisit(
  db: HubDb,
  tenantId: string,
  id: string,
  patch: UpdateRealEstateVisitData,
): Promise<RealEstateVisit | null> {
  const changes = selectedFields(patch, ['propertyId', 'contactId', 'startsAt', 'notes']);
  const rows = await db
    .update(realEstateVisit)
    .set({ ...changes, updatedAt: new Date() })
    .where(and(eq(realEstateVisit.tenantId, tenantId), eq(realEstateVisit.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function listRealEstateOffers(
  db: HubDb,
  tenantId: string,
  filters: RealEstateOfferFilters = {},
): Promise<RealEstateOffer[]> {
  const { limit, offset } = page(filters);
  const conditions = [eq(realEstateOffer.tenantId, tenantId)];
  if (filters.query?.trim()) {
    const search = pattern(filters.query.trim());
    conditions.push(
      or(ilike(realEstateOffer.amountMinor, search), ilike(realEstateOffer.notes, search))!,
    );
  }
  if (filters.propertyId) conditions.push(eq(realEstateOffer.propertyId, filters.propertyId));
  if (filters.contactId) conditions.push(eq(realEstateOffer.contactId, filters.contactId));
  if (filters.status) conditions.push(eq(realEstateOffer.status, filters.status));
  return db
    .select()
    .from(realEstateOffer)
    .where(and(...conditions))
    .orderBy(desc(realEstateOffer.createdAt), desc(realEstateOffer.id))
    .limit(limit)
    .offset(offset);
}

export async function getRealEstateOffer(
  db: HubDb,
  tenantId: string,
  id: string,
): Promise<RealEstateOffer | null> {
  const rows = await db
    .select()
    .from(realEstateOffer)
    .where(and(eq(realEstateOffer.tenantId, tenantId), eq(realEstateOffer.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function getRealEstateOfferForUpdate(
  db: HubDb,
  tenantId: string,
  id: string,
): Promise<RealEstateOffer | null> {
  const rows = await db
    .select()
    .from(realEstateOffer)
    .where(and(eq(realEstateOffer.tenantId, tenantId), eq(realEstateOffer.id, id)))
    .for('update')
    .limit(1);
  return rows[0] ?? null;
}

export async function createRealEstateOffer(
  db: HubDb,
  data: CreateRealEstateOfferData,
): Promise<RealEstateOffer> {
  const rows = await db
    .insert(realEstateOffer)
    .values({
      tenantId: data.tenantId,
      propertyId: data.propertyId,
      contactId: data.contactId,
      amountMinor: data.amountMinor,
      currency: data.currency,
      status: data.status,
      notes: data.notes ?? null,
    })
    .returning();
  if (!rows[0]) throw new Error('createRealEstateOffer: no row returned');
  return rows[0];
}

export async function updateRealEstateOffer(
  db: HubDb,
  tenantId: string,
  id: string,
  patch: UpdateRealEstateOfferData,
): Promise<RealEstateOffer | null> {
  const changes = selectedFields(patch, [
    'propertyId',
    'contactId',
    'amountMinor',
    'currency',
    'status',
    'notes',
  ]);
  const rows = await db
    .update(realEstateOffer)
    .set({ ...changes, updatedAt: new Date() })
    .where(and(eq(realEstateOffer.tenantId, tenantId), eq(realEstateOffer.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function listRealEstateOperations(
  db: HubDb,
  tenantId: string,
  filters: RealEstateOperationFilters = {},
): Promise<RealEstateOperation[]> {
  const { limit, offset } = page(filters);
  const conditions = [eq(realEstateOperation.tenantId, tenantId)];
  if (filters.query?.trim()) {
    const search = pattern(filters.query.trim());
    conditions.push(ilike(realEstateOperation.notes, search));
  }
  if (filters.propertyId) conditions.push(eq(realEstateOperation.propertyId, filters.propertyId));
  if (filters.contactId) conditions.push(eq(realEstateOperation.contactId, filters.contactId));
  if (filters.status) conditions.push(eq(realEstateOperation.status, filters.status));
  return db
    .select()
    .from(realEstateOperation)
    .where(and(...conditions))
    .orderBy(desc(realEstateOperation.createdAt), desc(realEstateOperation.id))
    .limit(limit)
    .offset(offset);
}

export async function getRealEstateOperation(
  db: HubDb,
  tenantId: string,
  id: string,
): Promise<RealEstateOperation | null> {
  const rows = await db
    .select()
    .from(realEstateOperation)
    .where(and(eq(realEstateOperation.tenantId, tenantId), eq(realEstateOperation.id, id)))
    .limit(1);
  return rows[0] ?? null;
}

export async function getRealEstateOperationForUpdate(
  db: HubDb,
  tenantId: string,
  id: string,
): Promise<RealEstateOperation | null> {
  const rows = await db
    .select()
    .from(realEstateOperation)
    .where(and(eq(realEstateOperation.tenantId, tenantId), eq(realEstateOperation.id, id)))
    .for('update')
    .limit(1);
  return rows[0] ?? null;
}

export async function createRealEstateOperation(
  db: HubDb,
  data: CreateRealEstateOperationData,
): Promise<RealEstateOperation> {
  const rows = await db
    .insert(realEstateOperation)
    .values({
      tenantId: data.tenantId,
      propertyId: data.propertyId,
      contactId: data.contactId ?? null,
      offerId: data.offerId ?? null,
      status: data.status,
      notes: data.notes ?? null,
    })
    .returning();
  if (!rows[0]) throw new Error('createRealEstateOperation: no row returned');
  return rows[0];
}

export async function updateRealEstateOperation(
  db: HubDb,
  tenantId: string,
  id: string,
  patch: UpdateRealEstateOperationData,
): Promise<RealEstateOperation | null> {
  const changes = selectedFields(patch, ['propertyId', 'contactId', 'offerId', 'status', 'notes']);
  const rows = await db
    .update(realEstateOperation)
    .set({ ...changes, updatedAt: new Date() })
    .where(and(eq(realEstateOperation.tenantId, tenantId), eq(realEstateOperation.id, id)))
    .returning();
  return rows[0] ?? null;
}

export async function listRealEstatePropertyOptions(
  db: HubDb,
  tenantId: string,
): Promise<Array<{ id: string; title: string }>> {
  return db
    .select({ id: realEstateProperty.id, title: realEstateProperty.title })
    .from(realEstateProperty)
    .where(eq(realEstateProperty.tenantId, tenantId))
    .orderBy(asc(realEstateProperty.title), asc(realEstateProperty.id));
}
export async function listRealEstateOfferOptions(
  db: HubDb,
  tenantId: string,
  propertyId: string,
): Promise<
  Array<
    Pick<RealEstateOffer, 'id' | 'propertyId' | 'contactId' | 'amountMinor' | 'currency' | 'status'>
  >
> {
  return db
    .select({
      id: realEstateOffer.id,
      propertyId: realEstateOffer.propertyId,
      contactId: realEstateOffer.contactId,
      amountMinor: realEstateOffer.amountMinor,
      currency: realEstateOffer.currency,
      status: realEstateOffer.status,
    })
    .from(realEstateOffer)
    .where(and(eq(realEstateOffer.tenantId, tenantId), eq(realEstateOffer.propertyId, propertyId)))
    .orderBy(desc(realEstateOffer.createdAt), desc(realEstateOffer.id));
}
