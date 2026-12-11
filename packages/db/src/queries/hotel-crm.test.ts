import { describe, expect, it } from 'vitest';
import { hotelDateIsValid, validateHotelReservationDates } from './hotel-crm.js';

describe('hotel dates preserve requests without dates and validate booking ranges', () => {
  it('allows a request and its cancellation without inventing dates', () => {
    expect(() => validateHotelReservationDates({ status: 'request' })).not.toThrow();
    expect(() => validateHotelReservationDates({ status: 'cancelled', checkIn: null, checkOut: null })).not.toThrow();
  });

  it.each(['pending', 'confirmed'] as const)('requires dates for %s', (status) => {
    expect(() => validateHotelReservationDates({ status })).toThrow(RangeError);
  });

  it.each([
    { status: 'request' as const, checkIn: '2026-12-01', checkOut: null },
    { status: 'confirmed' as const, checkIn: '2026-12-01', checkOut: '2026-12-01' },
    { status: 'pending' as const, checkIn: '2026-12-02', checkOut: '2026-12-01' },
    { status: 'request' as const, checkIn: '2026-02-30', checkOut: '2026-03-02' },
  ])('rejects invalid or incomplete range $checkIn / $checkOut', (fields) => {
    expect(() => validateHotelReservationDates(fields)).toThrow(RangeError);
  });

  it.each(['2026-02-30', '2026-1-01', 'not-a-date', '0000-01-01', '2026-12-01T12:00:00Z'])('rejects non-calendar date %s', (date) => {
    expect(hotelDateIsValid(date)).toBe(false);
  });

  it('accepts calendar leap days and a positive stay range', () => {
    expect(hotelDateIsValid('2028-02-29')).toBe(true);
    expect(() => validateHotelReservationDates({ status: 'confirmed', checkIn: '2028-02-29', checkOut: '2028-03-01' })).not.toThrow();
  });
});

// The SQL tests use Drizzle's real PostgreSQL query builder with a simulated driver.
import { beforeEach, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { recordTableQualified } from '../test-support/sql.js';
import { getTableConfig } from 'drizzle-orm/pg-core';
import type { HubDb } from '../client.js';
import { hotelGuest, hotelReservation, hotelRoom, hotelSettings } from '../schema/hotel-crm.js';
import {
  getHotelGuest, getHotelRoom, getHotelReservation, getHotelReservationForUpdate,
  listHotelGuests, listHotelGuestOptions, listHotelRooms, listHotelRoomOptions, listHotelReservations,
  updateHotelGuest, updateHotelRoom, updateHotelReservation, createHotelReservation, hasHotelRoomConflict, getHotelRoomAvailability,
} from './hotel-crm.js';

const TENANT = 'b9f19212-6146-46c5-9b3b-925f573667fd';
const ID = '745adfe9-f700-4366-8718-fbe72e841b58';
const ROOM = 'dfdf7d65-a0b7-46a0-b21a-643097f29c7e';
const execute = vi.fn<(query: string, params: unknown[]) => Promise<{ rows: unknown[][] }>>()
  .mockImplementation(async () => ({ rows: [] }));
const db = drizzle(recordTableQualified(execute)) as unknown as HubDb;

beforeEach(() => execute.mockReset().mockResolvedValue({ rows: [] }));

describe('hotel query tenant and relation boundaries', () => {
  it.each([
    { table: 'hotel_guest', get: getHotelGuest },
    { table: 'hotel_room', get: getHotelRoom },
    { table: 'hotel_reservation', get: getHotelReservation },
  ])('scopes $table IDs by tenant', async ({ table, get }) => {
    await expect(get(db, TENANT, ID)).resolves.toBeNull();
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain(`"${table}"."tenant_id" = $1`);
    expect(query).toContain(`"${table}"."id" = $2`);
    expect(params).toEqual([TENANT, ID, 1]);
  });

  it('locks only the tenant-scoped reservation for an update', async () => {
    await getHotelReservationForUpdate(db, TENANT, ID);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain('"hotel_reservation"."tenant_id" = $1');
    expect(query).toContain('for update');
    expect(params).toEqual([TENANT, ID, 1]);
  });

  it.each([
    { table: 'hotel_guest', list: listHotelGuests },
    { table: 'hotel_room', list: listHotelRooms },
    { table: 'hotel_reservation', list: listHotelReservations },
  ])('paginates $table with stable ordering and literal searches', async ({ table, list }) => {
    await list(db, TENANT, { query: '%_', limit: 20, offset: 40 });
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toContain(`"${table}"."tenant_id" = $1`);
    expect(query).toContain(`order by "${table}"."created_at" desc, "${table}"."id" desc`);
    expect(params).toContain('%\\%\\_%');
    expect(params.slice(-2)).toEqual([20, 40]);
  });

  it.each([listHotelGuestOptions, listHotelRoomOptions])('returns complete association choices scoped to the tenant', async (options) => {
    await options(db, TENANT);
    const [query, params] = execute.mock.calls[0]!;
    expect(query).not.toContain('limit');
    expect(params).toEqual([TENANT]);
  });

  it('joins contact identity using matching tenant IDs without duplicating identity fields in hotel_guest', async () => {
    await listHotelGuests(db, TENANT);
    const [query] = execute.mock.calls[0]!;
    expect(query).toContain('"crm_contact"."tenant_id" = "hotel_guest"."tenant_id"');
    const columns = getTableConfig(hotelGuest).columns.map((column) => column.name);
    expect(columns).not.toContain('email');
    expect(columns).not.toContain('name');
  });

  it.each([
    { table: 'hotel_guest', run: () => updateHotelGuest(db, TENANT, ID, { preferences: null }) },
    { table: 'hotel_room', run: () => updateHotelRoom(db, TENANT, ID, { notes: null }) },
    { table: 'hotel_reservation', run: () => updateHotelReservation(db, TENANT, ID, { quoteNotes: null }) },
  ])('updates $table with explicit tenant and ID predicates', async ({ table, run }) => {
    await expect(run()).resolves.toBeNull();
    const [query, params] = execute.mock.calls[0]!;
    expect(query).toMatch(new RegExp(`"${table}"\\."tenant_id" = \\$\\d+`));
    expect(query).toMatch(new RegExp(`"${table}"\\."id" = \\$\\d+`));
    expect(params).toContain(null);
    expect(params).toContain(TENANT);
    expect(params).toContain(ID);
  });

  it('filters unknown immutable and monetary input keys from direct reservation updates', async () => {
    await updateHotelReservation(db, TENANT, ID, { title: 'Allowed', tenantId: 'forbidden', totalMinor: '999999' } as { title: string });
    const [query, params] = execute.mock.calls[0]!;
    const setClause = query.split(' where ')[0]!;
    expect(setClause).not.toContain('"tenant_id" =');
    expect(setClause).not.toContain('"total_minor" =');
    expect(params).not.toContain('forbidden');
    expect(params).not.toContain('999999');
  });

  it('rejects undated confirmed reservation before issuing SQL', async () => {
    await expect(createHotelReservation(db, TENANT, { guestId: ID, title: 'Trip', status: 'confirmed' })).rejects.toThrow(RangeError);
    expect(execute).not.toHaveBeenCalled();
  });

  it('declares the settings policy without a default and links every reservation association by tenant', () => {
    expect(hotelSettings.pendingBlocksRoom.hasDefault).toBe(false);
    expect(hotelSettings.currency.hasDefault).toBe(false);
    const config = getTableConfig(hotelReservation);
    expect(config.foreignKeys).toHaveLength(5);
    for (const key of config.foreignKeys.filter((candidate) => candidate.reference().columns.length > 1)) {
      expect(key.reference().columns[1]!.name).toBe('tenant_id');
      expect(key.reference().foreignColumns[1]!.name).toBe('tenant_id');
    }
    expect(getTableConfig(hotelRoom).uniqueConstraints.some((constraint) => constraint.name === 'hotel_room_id_tenant_unique')).toBe(true);
  });

  it('requires configured policy before availability lookup', async () => {
    await expect(hasHotelRoomConflict(db, TENANT, ROOM, '2026-12-01', '2026-12-03')).rejects.toThrow('Hotel policy');
    expect(execute).toHaveBeenCalledOnce();
  });

  it.each([false, true])('checks overlap with pending blocking explicitly %s', async (pendingBlocksRoom) => {
    execute.mockResolvedValueOnce({ rows: [[TENANT, pendingBlocksRoom, null, '2026-11-29T00:00:00Z']] });
    execute.mockResolvedValueOnce({ rows: [[ID]] });
    await expect(hasHotelRoomConflict(db, TENANT, ROOM, '2026-12-01', '2026-12-03', ID)).resolves.toBe(true);
    const [query, params] = execute.mock.calls[1]!;
    expect(query).toContain('"hotel_reservation"."tenant_id" = $1');
    expect(query).toContain('"hotel_reservation"."room_id" = $2');
    expect(query).toContain('"hotel_reservation"."check_in" <');
    expect(query).toContain('"hotel_reservation"."check_out" >');
    expect(params).toContain('confirmed');
    expect(params.includes('pending')).toBe(pendingBlocksRoom);
    expect(params).toContain(ID);
  });

  it('returns distinct assigned room IDs for overlapping stays and excludes the reservation being edited', async () => {
    execute.mockResolvedValueOnce({ rows: [[TENANT, true, null, '2026-11-29T00:00:00Z']] });
    execute.mockResolvedValueOnce({ rows: [[ROOM]] });
    await expect(getHotelRoomAvailability(db, TENANT, '2026-12-01', '2026-12-03', ID))
      .resolves.toEqual({ pendingBlocksRoom: true, blockedRoomIds: [ROOM] });
    const [query, params] = execute.mock.calls[1]!;
    expect(query).toContain('select distinct "room_id"');
    expect(query).toContain('"hotel_reservation"."room_id" is not null');
    expect(query).toContain('"hotel_reservation"."check_in" <');
    expect(query).toContain('"hotel_reservation"."check_out" >');
    expect(params).toEqual([TENANT, '2026-12-03', '2026-12-01', 'pending', 'confirmed', ID]);
  });
});
