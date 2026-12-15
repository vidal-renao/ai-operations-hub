import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hotelCrmRouter } from './hotel-crm';

const mocks = vi.hoisted(() => ({
  getOrganizationBySlug: vi.fn(), withTenant: vi.fn(), audit: vi.fn(), getCrmAccount: vi.fn(), getCrmContact: vi.fn(),
  getHotelSettings: vi.fn(), getHotelSettingsForUpdate: vi.fn(), setHotelSettings: vi.fn(),
  listHotelGuests: vi.fn(), listHotelGuestOptions: vi.fn(), getHotelGuest: vi.fn(), createHotelGuest: vi.fn(), updateHotelGuest: vi.fn(),
  listHotelRooms: vi.fn(), listHotelRoomOptions: vi.fn(), getHotelRoom: vi.fn(), createHotelRoom: vi.fn(), updateHotelRoom: vi.fn(),
  listHotelReservations: vi.fn(), getHotelReservation: vi.fn(), getHotelReservationForUpdate: vi.fn(),
  createHotelReservation: vi.fn(), updateHotelReservation: vi.fn(), hasHotelRoomConflict: vi.fn(), getHotelRoomAvailability: vi.fn(),
}));
vi.mock('@hub/db', async (importOriginal) => ({ ...await importOriginal<typeof import('@hub/db')>(), ...mocks }));

const tenant = '10000000-0000-4000-8000-000000000001';
const id = '20000000-0000-4000-8000-000000000002';
const contactId = '30000000-0000-4000-8000-000000000003';
const roomId = '40000000-0000-4000-8000-000000000004';
const tx = { name: 'hotel-transaction' };
const dates = { createdAt: new Date('2026-11-29T00:00:00Z'), updatedAt: new Date('2026-11-29T00:00:00Z') };
const guest = { id, tenantId: tenant, contactId, preferences: null, ...dates };
const room = { id: roomId, tenantId: tenant, label: '101', roomType: 'double', notes: null, ...dates };
const reservation = {
  id, tenantId: tenant, guestId: id, title: 'Trip', status: 'request' as const,
  companyAccountId: null, agencyAccountId: null, roomId: null, requestedRoomType: null,
  checkIn: null, checkOut: null, preferences: null, quoteNotes: null, notes: null,
  pricingMode: null, currency: null, nightlyRateMinor: null, totalMinor: null, ...dates,
};

function caller(permissions = ['*'], actorId = 'fixture-actor') {
  return hotelCrmRouter.createCaller({ tenantSlug: 'hotel-a', userPermissions: permissions, actorId });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getOrganizationBySlug.mockResolvedValue({ id: tenant, activeModules: ['hotel', 'crm'] });
  mocks.withTenant.mockImplementation(async (_tenant: string, operation: (connection: typeof tx) => unknown) => operation(tx));
  mocks.getCrmAccount.mockResolvedValue({ id: contactId });
  mocks.getCrmContact.mockResolvedValue({ id: contactId });
  mocks.getHotelSettings.mockResolvedValue({ pendingBlocksRoom: false, currency: 'CHF' });
  mocks.getHotelSettingsForUpdate.mockImplementation(() => mocks.getHotelSettings());
  mocks.setHotelSettings.mockImplementation(async (_db, _tenant, pendingBlocksRoom, currency) => ({ pendingBlocksRoom, currency: currency ?? null }));
  mocks.getHotelGuest.mockResolvedValue(guest);
  mocks.createHotelGuest.mockResolvedValue(guest);
  mocks.updateHotelGuest.mockResolvedValue(guest);
  mocks.listHotelGuests.mockResolvedValue([{ ...guest, contactName: 'Guest fixture' }]);
  mocks.listHotelGuestOptions.mockResolvedValue([{ id, contactName: 'Guest fixture' }]);
  mocks.getHotelRoom.mockResolvedValue(room);
  mocks.createHotelRoom.mockResolvedValue(room);
  mocks.updateHotelRoom.mockResolvedValue(room);
  mocks.listHotelRooms.mockResolvedValue([room]);
  mocks.listHotelRoomOptions.mockResolvedValue([{ id: roomId, label: '101', roomType: 'double' }]);
  mocks.getHotelReservation.mockResolvedValue(reservation);
  mocks.getHotelReservationForUpdate.mockResolvedValue(reservation);
  mocks.listHotelReservations.mockResolvedValue([reservation]);
  mocks.createHotelReservation.mockImplementation(async (_db, _tenant, fields) => ({ ...reservation, ...fields }));
  mocks.updateHotelReservation.mockImplementation(async (_db, _tenant, _id, fields, quote) => ({ ...reservation, ...fields, ...quote }));
  mocks.hasHotelRoomConflict.mockResolvedValue(false);
});

describe('hotel CRM authentication, tenant and module boundaries', () => {
  it('rejects anonymous access and forged tenant before DB', async () => {
    await expect(caller([], '').rooms.list({ tenantSlug: 'hotel-a' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller().reservations.list({ tenantSlug: 'hotel-b' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(mocks.getOrganizationBySlug).not.toHaveBeenCalled();
  });

  it('allows readers to consult while rejecting writes', async () => {
    await expect(caller(['crm.record.view']).guests.list({ tenantSlug: 'hotel-a' })).resolves.toHaveLength(1);
    await expect(caller(['crm.record.view']).rooms.create({ tenantSlug: 'hotel-a', label: '101', roomType: 'double' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(mocks.createHotelRoom).not.toHaveBeenCalled();
  });

  it('requires both the hotel and CRM modules', async () => {
    mocks.getOrganizationBySlug.mockResolvedValue({ id: tenant, activeModules: ['crm'] });
    await expect(caller().guests.list({ tenantSlug: 'hotel-a' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.listHotelGuests).not.toHaveBeenCalled();
  });

  it('rejects a guest contact from another company before insertion', async () => {
    mocks.getCrmContact.mockResolvedValue(null);
    await expect(caller().guests.create({ tenantSlug: 'hotel-a', contactId })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.createHotelGuest).not.toHaveBeenCalled();
  });

  it('hides a foreign guest or reservation ID', async () => {
    mocks.getHotelGuest.mockResolvedValue(null);
    mocks.getHotelReservationForUpdate.mockResolvedValue(null);
    await expect(caller().guests.get({ tenantSlug: 'hotel-a', id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(caller().reservations.update({ tenantSlug: 'hotel-a', id, notes: 'Change' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('rejects foreign room and agency associations', async () => {
    mocks.getHotelRoom.mockResolvedValue(null);
    await expect(caller().reservations.create({ tenantSlug: 'hotel-a', guestId: id, title: 'Trip', status: 'request', roomId })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    mocks.getCrmAccount.mockResolvedValue(null);
    await expect(caller().reservations.create({ tenantSlug: 'hotel-a', guestId: id, title: 'Trip', status: 'request', agencyAccountId: contactId })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.createHotelReservation).not.toHaveBeenCalled();
  });
});

describe('hotel requests, assignment policy and audit', () => {
  it('creates an undated request without selecting a policy or quoting implicitly', async () => {
    const result = await caller().reservations.create({ tenantSlug: 'hotel-a', guestId: id, title: 'Trip', status: 'request' });
    expect(result.checkIn).toBeNull();
    expect(result.currency).toBeNull();
    expect(mocks.getHotelSettings).not.toHaveBeenCalled();
    expect(mocks.audit).toHaveBeenCalledWith(tx, expect.objectContaining({ tenantId: tenant, actorId: 'fixture-actor', entityId: id }));
    expect(mocks.withTenant).toHaveBeenCalledOnce();
  });

  it.each(['pending', 'confirmed'] as const)('requires dates before creating a %s booking', async (status) => {
    await expect(caller().reservations.create({ tenantSlug: 'hotel-a', guestId: id, title: 'Trip', status })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.getOrganizationBySlug).not.toHaveBeenCalled();
    expect(mocks.createHotelReservation).not.toHaveBeenCalled();
  });

  it('validates a merged partial update against the locked current record', async () => {
    mocks.getHotelReservationForUpdate.mockResolvedValue({ ...reservation, status: 'confirmed', checkIn: '2026-12-01', checkOut: '2026-12-03' });
    await caller().reservations.update({ tenantSlug: 'hotel-a', id, notes: 'Updated preference' });
    expect(mocks.updateHotelReservation).toHaveBeenCalledWith(tx, tenant, id, { notes: 'Updated preference' }, undefined);
    await expect(caller().reservations.update({ tenantSlug: 'hotel-a', id, checkOut: '2026-11-30' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('requires an explicit policy value', async () => {
    await expect(caller().settings.set({ tenantSlug: 'hotel-a' } as never)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.setHotelSettings).not.toHaveBeenCalled();
  });

  it('keeps pending=false and records settings changes in the same transaction', async () => {
    await caller().settings.set({ tenantSlug: 'hotel-a', pendingBlocksRoom: false, currency: 'CHF' });
    expect(mocks.setHotelSettings).toHaveBeenCalledWith(tx, tenant, false, 'CHF');
    expect(mocks.audit).toHaveBeenCalledWith(tx, expect.objectContaining({ entityType: 'hotel_settings', actorId: 'fixture-actor' }));
  });

  it('maps SQL overlap rejection to CONFLICT without exposing database values', async () => {
    mocks.createHotelReservation.mockRejectedValue(new Error('sensitive database detail', { cause: { code: '23P01' } }));
    await expect(caller().reservations.create({ tenantSlug: 'hotel-a', guestId: id, title: 'Trip', status: 'confirmed', checkIn: '2026-12-01', checkOut: '2026-12-03', roomId }))
      .rejects.toMatchObject({ code: 'CONFLICT', message: 'Room reservations conflict with the configured hotel policy' });
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it('propagates an audit failure so the enclosing transaction rolls back', async () => {
    mocks.audit.mockRejectedValue(new Error('audit unavailable'));
    await expect(caller().rooms.create({ tenantSlug: 'hotel-a', label: '101', roomType: 'double' })).rejects.toThrow('audit unavailable');
  });

  it('checks room availability only in the authorized company', async () => {
    await expect(caller().rooms.availability({ tenantSlug: 'hotel-a', roomId, checkIn: '2026-12-01', checkOut: '2026-12-03' })).resolves.toEqual({ conflict: false });
    expect(mocks.hasHotelRoomConflict).toHaveBeenCalledWith(tx, tenant, roomId, '2026-12-01', '2026-12-03', undefined);
  });

  it('returns only room availability for a valid stay in the authorized company', async () => {
    const stay = { tenantSlug: 'hotel-a', checkIn: '2026-12-01', checkOut: '2026-12-03', excludeId: id };
    const availability = { pendingBlocksRoom: true, blockedRoomIds: [roomId] };
    mocks.getHotelRoomAvailability.mockResolvedValue(availability);
    const reader = caller(['crm.record.view']);
    await expect(reader.rooms.availabilityForStay(stay)).resolves.toEqual(availability);
    await expect(reader.rooms.availabilityForStay({ ...stay, tenantSlug: 'hotel-b' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(reader.rooms.availabilityForStay({ ...stay, checkOut: stay.checkIn })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(mocks.getHotelRoomAvailability).toHaveBeenCalledTimes(1);
    expect(mocks.getHotelRoomAvailability).toHaveBeenCalledWith(tx, tenant, stay.checkIn, stay.checkOut, id);
  });
});

describe('hotel quote snapshots', () => {
  it('requires configured currency and rejects a stale expected currency', async () => {
    mocks.getHotelSettings.mockResolvedValue({ pendingBlocksRoom: false, currency: null });
    await expect(caller().reservations.quote({ tenantSlug: 'hotel-a', id, pricingMode: 'manual', expectedCurrency: 'CHF', manualTotalMinor: '100' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    mocks.getHotelSettings.mockResolvedValue({ pendingBlocksRoom: false, currency: 'EUR' });
    await expect(caller().reservations.quote({ tenantSlug: 'hotel-a', id, pricingMode: 'manual', expectedCurrency: 'CHF', manualTotalMinor: '100' })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(mocks.updateHotelReservation).not.toHaveBeenCalled();
  });

  it('stores the exact manual total with currency snapshot without changing reservation state', async () => {
    const result = await caller().reservations.quote({ tenantSlug: 'hotel-a', id, pricingMode: 'manual', expectedCurrency: 'CHF', manualTotalMinor: '12345' });
    expect(result.status).toBe('request');
    expect(result.totalMinor).toBe('12345');
    expect(result.currency).toBe('CHF');
    expect(mocks.getHotelSettingsForUpdate).toHaveBeenCalledWith(tx, tenant);
    expect(mocks.updateHotelReservation).toHaveBeenCalledWith(tx, tenant, id, {}, { pricingMode: 'manual', currency: 'CHF', nightlyRateMinor: null, totalMinor: '12345' });
  });

  it('recalculates an existing nightly quote on date changes using its stored rate and currency', async () => {
    mocks.getHotelReservationForUpdate.mockResolvedValue({ ...reservation, status: 'confirmed', checkIn: '2026-12-01', checkOut: '2026-12-03', pricingMode: 'nightly', currency: 'CHF', nightlyRateMinor: '1000', totalMinor: '2000' });
    mocks.getHotelSettings.mockResolvedValue({ pendingBlocksRoom: false, currency: 'JPY' });
    await caller().reservations.update({ tenantSlug: 'hotel-a', id, checkOut: '2026-12-05' });
    expect(mocks.updateHotelReservation).toHaveBeenCalledWith(tx, tenant, id, { checkOut: '2026-12-05' }, { pricingMode: 'nightly', currency: 'CHF', nightlyRateMinor: '1000', totalMinor: '4000' });
    expect(mocks.getHotelSettings).not.toHaveBeenCalled();
  });
});
