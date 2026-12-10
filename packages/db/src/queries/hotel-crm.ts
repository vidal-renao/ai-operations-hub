import { and, asc, desc, eq, getTableColumns, gt, ilike, inArray, isNotNull, lt, ne, or, sql } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { auditLog } from '../schema/itsm.js';
import { crmContact } from '../schema/crm.js';
import { hotelGuest, hotelReservation, hotelRoom, hotelSettings } from '../schema/hotel-crm.js';
import type { HotelGuest, HotelPublicBookingSettings, HotelReservation, HotelReservationStatus, HotelRoom, HotelSettings } from '../schema/hotel-crm.js';

export interface HotelListFilters { query?: string; limit?: number; offset?: number }
export interface HotelGuestFields { contactId: string; preferences?: string | null }
export interface HotelRoomFields { label: string; roomType: string; notes?: string | null }
export interface HotelReservationDates {
  status: HotelReservationStatus;
  checkIn?: string | null;
  checkOut?: string | null;
}
export interface HotelReservationFields extends HotelReservationDates {
  guestId: string;
  title: string;
  companyAccountId?: string | null;
  agencyAccountId?: string | null;
  roomId?: string | null;
  requestedRoomType?: string | null;
  preferences?: string | null;
  quoteNotes?: string | null;
  notes?: string | null;
}
export interface HotelQuoteSnapshot {
  pricingMode: 'manual' | 'nightly';
  currency: string;
  nightlyRateMinor: string | null;
  totalMinor: string;
}
export interface HotelReservationListFilters extends HotelListFilters {
  status?: HotelReservationStatus;
  guestId?: string;
  roomId?: string;
}
export interface HotelGuestSummary extends HotelGuest { contactName: string }

export function hotelDateIsValid(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateHotelReservationDates(fields: HotelReservationDates): void {
  const checkIn = fields.checkIn ?? null;
  const checkOut = fields.checkOut ?? null;
  if (checkIn === null && checkOut === null && (fields.status === 'request' || fields.status === 'cancelled')) return;
  if (checkIn === null || checkOut === null || !hotelDateIsValid(checkIn) || !hotelDateIsValid(checkOut) || checkOut <= checkIn) {
    throw new RangeError('Hotel reservation requires a valid check-in and a later check-out');
  }
}

function pagination(filters: HotelListFilters): { limit: number; offset: number } {
  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
    throw new RangeError('Invalid hotel list pagination');
  }
  return { limit, offset };
}

function searchPattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, '\\$&')}%`;
}

export async function getHotelSettings(db: HubDb, tenantId: string): Promise<HotelSettings | null> {
  const rows = await db.select().from(hotelSettings).where(eq(hotelSettings.tenantId, tenantId)).limit(1);
  return rows[0] ?? null;
}

export async function getHotelSettingsForUpdate(db: HubDb, tenantId: string): Promise<HotelSettings | null> {
  const rows = await db.select().from(hotelSettings).where(eq(hotelSettings.tenantId, tenantId)).limit(1).for('update');
  return rows[0] ?? null;
}

/** The migration's policy guard validates existing bookings under the requested setting. */
export async function setHotelSettings(db: HubDb, tenantId: string, pendingBlocksRoom: boolean, currency?: string | null): Promise<HotelSettings> {
  const rows = await db.insert(hotelSettings).values({ tenantId, pendingBlocksRoom, currency: currency ?? null }).onConflictDoUpdate({
    target: hotelSettings.tenantId, set: { pendingBlocksRoom, ...(currency !== undefined ? { currency } : {}), updatedAt: new Date() },
  }).returning();
  if (!rows[0]) throw new Error('setHotelSettings: update returned no row');
  return rows[0];
}

export async function listHotelGuests(db: HubDb, tenantId: string, filters: HotelListFilters = {}): Promise<HotelGuestSummary[]> {
  const { limit, offset } = pagination(filters);
  const conditions = [eq(hotelGuest.tenantId, tenantId)];
  if (filters.query?.trim()) {
    const pattern = searchPattern(filters.query.trim());
    conditions.push(or(ilike(crmContact.name, pattern), ilike(crmContact.email, pattern), ilike(crmContact.phone, pattern))!);
  }
  return db.select({ ...getTableColumns(hotelGuest), contactName: crmContact.name }).from(hotelGuest)
    .innerJoin(crmContact, and(eq(crmContact.id, hotelGuest.contactId), eq(crmContact.tenantId, hotelGuest.tenantId)))
    .where(and(...conditions)).orderBy(desc(hotelGuest.createdAt), desc(hotelGuest.id)).limit(limit).offset(offset);
}

export async function listHotelGuestOptions(db: HubDb, tenantId: string): Promise<Array<{ id: string; contactName: string }>> {
  return db.select({ id: hotelGuest.id, contactName: crmContact.name }).from(hotelGuest)
    .innerJoin(crmContact, and(eq(crmContact.id, hotelGuest.contactId), eq(crmContact.tenantId, hotelGuest.tenantId)))
    .where(eq(hotelGuest.tenantId, tenantId)).orderBy(asc(crmContact.name), asc(hotelGuest.id));
}

export async function getHotelGuest(db: HubDb, tenantId: string, id: string): Promise<HotelGuest | null> {
  const rows = await db.select().from(hotelGuest)
    .where(and(eq(hotelGuest.tenantId, tenantId), eq(hotelGuest.id, id))).limit(1);
  return rows[0] ?? null;
}

export async function createHotelGuest(db: HubDb, tenantId: string, fields: HotelGuestFields): Promise<HotelGuest> {
  const rows = await db.insert(hotelGuest).values({ tenantId, contactId: fields.contactId, preferences: fields.preferences ?? null }).returning();
  if (!rows[0]) throw new Error('createHotelGuest: insert returned no row');
  return rows[0];
}

export async function updateHotelGuest(db: HubDb, tenantId: string, id: string, fields: Partial<HotelGuestFields>): Promise<HotelGuest | null> {
  const changes: Partial<HotelGuestFields> & { updatedAt: Date } = { updatedAt: new Date() };
  if (fields.contactId !== undefined) changes.contactId = fields.contactId;
  if (fields.preferences !== undefined) changes.preferences = fields.preferences;
  const rows = await db.update(hotelGuest).set(changes)
    .where(and(eq(hotelGuest.tenantId, tenantId), eq(hotelGuest.id, id))).returning();
  return rows[0] ?? null;
}

export async function listHotelRooms(db: HubDb, tenantId: string, filters: HotelListFilters = {}): Promise<HotelRoom[]> {
  const { limit, offset } = pagination(filters);
  const conditions = [eq(hotelRoom.tenantId, tenantId)];
  if (filters.query?.trim()) {
    const pattern = searchPattern(filters.query.trim());
    conditions.push(or(ilike(hotelRoom.label, pattern), ilike(hotelRoom.roomType, pattern))!);
  }
  return db.select().from(hotelRoom).where(and(...conditions))
    .orderBy(desc(hotelRoom.createdAt), desc(hotelRoom.id)).limit(limit).offset(offset);
}

export async function listHotelRoomOptions(db: HubDb, tenantId: string): Promise<Array<{ id: string; label: string; roomType: string }>> {
  return db.select({ id: hotelRoom.id, label: hotelRoom.label, roomType: hotelRoom.roomType }).from(hotelRoom)
    .where(eq(hotelRoom.tenantId, tenantId)).orderBy(asc(hotelRoom.label), asc(hotelRoom.id));
}

export async function getHotelRoom(db: HubDb, tenantId: string, id: string): Promise<HotelRoom | null> {
  const rows = await db.select().from(hotelRoom)
    .where(and(eq(hotelRoom.tenantId, tenantId), eq(hotelRoom.id, id))).limit(1);
  return rows[0] ?? null;
}

export async function createHotelRoom(db: HubDb, tenantId: string, fields: HotelRoomFields): Promise<HotelRoom> {
  const rows = await db.insert(hotelRoom).values({ tenantId, label: fields.label, roomType: fields.roomType, notes: fields.notes ?? null }).returning();
  if (!rows[0]) throw new Error('createHotelRoom: insert returned no row');
  return rows[0];
}

export async function updateHotelRoom(db: HubDb, tenantId: string, id: string, fields: Partial<HotelRoomFields>): Promise<HotelRoom | null> {
  const changes: Partial<HotelRoomFields> & { updatedAt: Date } = { updatedAt: new Date() };
  if (fields.label !== undefined) changes.label = fields.label;
  if (fields.roomType !== undefined) changes.roomType = fields.roomType;
  if (fields.notes !== undefined) changes.notes = fields.notes;
  const rows = await db.update(hotelRoom).set(changes)
    .where(and(eq(hotelRoom.tenantId, tenantId), eq(hotelRoom.id, id))).returning();
  return rows[0] ?? null;
}

export async function listHotelReservations(db: HubDb, tenantId: string, filters: HotelReservationListFilters = {}): Promise<HotelReservation[]> {
  const { limit, offset } = pagination(filters);
  const conditions = [eq(hotelReservation.tenantId, tenantId)];
  if (filters.status !== undefined) conditions.push(eq(hotelReservation.status, filters.status));
  if (filters.guestId !== undefined) conditions.push(eq(hotelReservation.guestId, filters.guestId));
  if (filters.roomId !== undefined) conditions.push(eq(hotelReservation.roomId, filters.roomId));
  if (filters.query?.trim()) {
    const pattern = searchPattern(filters.query.trim());
    conditions.push(or(ilike(hotelReservation.title, pattern), ilike(hotelReservation.notes, pattern))!);
  }
  return db.select().from(hotelReservation).where(and(...conditions))
    .orderBy(desc(hotelReservation.createdAt), desc(hotelReservation.id)).limit(limit).offset(offset);
}

export async function getHotelReservation(db: HubDb, tenantId: string, id: string): Promise<HotelReservation | null> {
  const rows = await db.select().from(hotelReservation)
    .where(and(eq(hotelReservation.tenantId, tenantId), eq(hotelReservation.id, id))).limit(1);
  return rows[0] ?? null;
}

export async function getHotelReservationForUpdate(db: HubDb, tenantId: string, id: string): Promise<HotelReservation | null> {
  const rows = await db.select().from(hotelReservation)
    .where(and(eq(hotelReservation.tenantId, tenantId), eq(hotelReservation.id, id))).limit(1).for('update');
  return rows[0] ?? null;
}

function reservationChanges(fields: Partial<HotelReservationFields>): Partial<HotelReservationFields> {
  const changes: Partial<HotelReservationFields> = {};
  if (fields.guestId !== undefined) changes.guestId = fields.guestId;
  if (fields.title !== undefined) changes.title = fields.title;
  if (fields.status !== undefined) changes.status = fields.status;
  if (fields.companyAccountId !== undefined) changes.companyAccountId = fields.companyAccountId;
  if (fields.agencyAccountId !== undefined) changes.agencyAccountId = fields.agencyAccountId;
  if (fields.roomId !== undefined) changes.roomId = fields.roomId;
  if (fields.requestedRoomType !== undefined) changes.requestedRoomType = fields.requestedRoomType;
  if (fields.checkIn !== undefined) changes.checkIn = fields.checkIn;
  if (fields.checkOut !== undefined) changes.checkOut = fields.checkOut;
  if (fields.preferences !== undefined) changes.preferences = fields.preferences;
  if (fields.quoteNotes !== undefined) changes.quoteNotes = fields.quoteNotes;
  if (fields.notes !== undefined) changes.notes = fields.notes;
  return changes;
}

export async function createHotelReservation(db: HubDb, tenantId: string, fields: HotelReservationFields, webBooking?: { key: string; quote: HotelQuoteSnapshot }): Promise<HotelReservation> {
  validateHotelReservationDates(fields);
  const rows = await db.insert(hotelReservation).values({
    tenantId, guestId: fields.guestId, title: fields.title, status: fields.status, ...reservationChanges(fields),
    ...(webBooking ? { webBookingKey: webBooking.key, ...webBooking.quote } : {}),
  }).returning();
  if (!rows[0]) throw new Error('createHotelReservation: insert returned no row');
  return rows[0];
}

/** The SQL guard serializes room assignments and policy changes, including direct writes. */
export async function updateHotelReservation(db: HubDb, tenantId: string, id: string, fields: Partial<HotelReservationFields>, quote?: HotelQuoteSnapshot): Promise<HotelReservation | null> {
  const rows = await db.update(hotelReservation).set({ ...reservationChanges(fields), ...(quote ? { pricingMode: quote.pricingMode, currency: quote.currency, nightlyRateMinor: quote.nightlyRateMinor, totalMinor: quote.totalMinor } : {}), updatedAt: new Date() })
    .where(and(eq(hotelReservation.tenantId, tenantId), eq(hotelReservation.id, id))).returning();
  return rows[0] ?? null;
}

function overlappingHotelStays(checkIn: string, checkOut: string, pendingBlocksRoom: boolean, excludeId?: string) {
  const conditions = [
    lt(hotelReservation.checkIn, checkOut), gt(hotelReservation.checkOut, checkIn),
    pendingBlocksRoom
      ? inArray(hotelReservation.status, ['pending', 'confirmed'])
      : eq(hotelReservation.status, 'confirmed'),
  ];
  if (excludeId !== undefined) conditions.push(ne(hotelReservation.id, excludeId));
  return conditions;
}

/** Return only room IDs. The write-time SQL guard still makes the atomic decision. */
export async function getHotelRoomAvailability(
  db: HubDb, tenantId: string, checkIn: string, checkOut: string, excludeId?: string,
): Promise<{ pendingBlocksRoom: boolean; blockedRoomIds: string[] } | null> {
  validateHotelReservationDates({ status: 'confirmed', checkIn, checkOut });
  const settings = await getHotelSettings(db, tenantId);
  if (!settings) return null;
  const rows = await db.selectDistinct({ roomId: hotelReservation.roomId }).from(hotelReservation).where(and(
    eq(hotelReservation.tenantId, tenantId), isNotNull(hotelReservation.roomId),
    ...overlappingHotelStays(checkIn, checkOut, settings.pendingBlocksRoom, excludeId),
  ));
  return { pendingBlocksRoom: settings.pendingBlocksRoom, blockedRoomIds: rows.flatMap(({ roomId }) => roomId === null ? [] : [roomId]) };
}

/** Informational availability. The write-time SQL guard makes the final atomic decision. */
export async function hasHotelRoomConflict(
  db: HubDb, tenantId: string, roomId: string, checkIn: string, checkOut: string, excludeId?: string,
): Promise<boolean> {
  validateHotelReservationDates({ status: 'confirmed', checkIn, checkOut });
  const settings = await getHotelSettings(db, tenantId);
  if (!settings) throw new RangeError('Hotel policy must be configured before checking room availability');
  const rows = await db.select({ id: hotelReservation.id }).from(hotelReservation).where(and(
    eq(hotelReservation.tenantId, tenantId), eq(hotelReservation.roomId, roomId),
    ...overlappingHotelStays(checkIn, checkOut, settings.pendingBlocksRoom, excludeId),
  )).limit(1);
  return rows.length > 0;
}

export async function setHotelPublicBooking(
  db: HubDb, tenantId: string, config: HotelPublicBookingSettings | null,
): Promise<void> {
  await db.update(hotelSettings).set({ publicBooking: config, updatedAt: new Date() })
    .where(eq(hotelSettings.tenantId, tenantId));
}

export async function getHotelWebBooking(db: HubDb, tenantId: string, key: string): Promise<HotelReservation | null> {
  const [record] = await db.select().from(hotelReservation)
    .where(and(eq(hotelReservation.tenantId, tenantId), eq(hotelReservation.webBookingKey, key)));
  return record ?? null;
}

export async function listAvailableHotelRooms(
  db: HubDb, tenantId: string, checkIn: string, checkOut: string, pendingBlocksRoom: boolean, roomTypes: string[], lockFirst = false,
): Promise<Array<{ id: string; roomType: string }>> {
  if (roomTypes.length === 0) return [];
  const conflicts = db.select({ id: hotelReservation.id }).from(hotelReservation).where(and(
    eq(hotelReservation.tenantId, tenantId), eq(hotelReservation.roomId, hotelRoom.id),
    ...overlappingHotelStays(checkIn, checkOut, pendingBlocksRoom),
  ));
  const available = db.select({ id: hotelRoom.id, roomType: hotelRoom.roomType }).from(hotelRoom).where(and(
    eq(hotelRoom.tenantId, tenantId), inArray(hotelRoom.roomType, roomTypes),
    sql`NOT EXISTS (${conflicts})`,
  )).orderBy(asc(hotelRoom.id));
  return lockFirst ? available.limit(1).for('share') : available;
}

export async function getHotelWebBookingVolume(db: HubDb, tenantId: string, source: string) {
  const [result] = await db.select({
    hotel: sql<number>`count(*)::int`,
    source: sql<number>`(count(*) FILTER (WHERE ${auditLog.payload}->>'source' = ${source}))::int`,
  }).from(auditLog).where(and(
    eq(auditLog.tenantId, tenantId), eq(auditLog.action, 'hotel.reservation.web_book'),
    gt(auditLog.createdAt, sql`now() - interval '1 hour'`),
  ));
  return result ?? { hotel: 0, source: 0 };
}
