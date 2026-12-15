import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  audit, withTenant, getOrganizationBySlug, getCrmAccount, getCrmContact,
  getHotelSettings, getHotelSettingsForUpdate, setHotelSettings, hotelDateIsValid, validateHotelReservationDates,
  listHotelGuests, listHotelGuestOptions, getHotelGuest, createHotelGuest, updateHotelGuest,
  listHotelRooms, listHotelRoomOptions, getHotelRoom, createHotelRoom, updateHotelRoom,
  listHotelReservations, getHotelReservation, getHotelReservationForUpdate,
  createHotelReservation, updateHotelReservation, hasHotelRoomConflict, getHotelRoomAvailability,
} from '@hub/db';
import type { HubDb, HotelGuestFields, HotelRoomFields, HotelReservationFields, HotelQuoteSnapshot } from '@hub/db';
import { calculateHotelQuote } from '@/lib/hotel-money';
import { currencyMinorDigits } from '@/lib/msp-money';
import { strictPermissionProcedure, router } from '../trpc';

const Tenant = z.object({ tenantSlug: z.string().min(1) });
const Id = Tenant.extend({ id: z.string().uuid() });
const List = Tenant.extend({
  query: z.string().trim().max(320).optional(),
  limit: z.number().int().min(1).max(100).default(50), offset: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
});
const NullableText = z.string().max(10_000).nullable().optional();
const NullableId = z.string().uuid().nullable().optional();
const CalendarDate = z.string().refine(hotelDateIsValid, 'Invalid calendar date');
const StayDates = Tenant.extend({
  checkIn: CalendarDate, checkOut: CalendarDate, excludeId: z.string().uuid().optional(),
});
const Status = z.enum(['request', 'pending', 'confirmed', 'cancelled']);
const Minor = z.string().regex(/^(0|[1-9][0-9]{0,19})$/);
const GuestFields = z.object({ contactId: z.string().uuid(), preferences: NullableText });
const RoomFields = z.object({ label: z.string().trim().min(1).max(255), roomType: z.string().trim().min(1).max(255), notes: NullableText });
const ReservationFields = z.object({
  guestId: z.string().uuid(), title: z.string().trim().min(1).max(255), status: Status,
  companyAccountId: NullableId, agencyAccountId: NullableId, roomId: NullableId,
  requestedRoomType: z.string().trim().max(255).nullable().optional(),
  checkIn: CalendarDate.nullable().optional(), checkOut: CalendarDate.nullable().optional(),
  preferences: NullableText, quoteNotes: NullableText, notes: NullableText,
});
const ReservationPatch = ReservationFields.partial();
const Timestamps = {
  createdAt: z.date().transform((date) => date.toISOString()),
  updatedAt: z.date().transform((date) => date.toISOString()),
};
const GuestOutput = z.object({ id: z.string().uuid(), contactId: z.string().uuid(), preferences: z.string().nullable(), ...Timestamps });
const RoomOutput = z.object({ id: z.string().uuid(), label: z.string(), roomType: z.string(), notes: z.string().nullable(), ...Timestamps });
const SettingsOutput = z.object({
  pendingBlocksRoom: z.boolean(),
  currency: z.string().nullable(),
  publicBooking: z.object({
    currency: z.string(),
    rates: z.array(z.object({ roomType: z.string(), nightlyRateMinor: Minor })),
  }).nullish(),
});
const ReservationOutput = z.object({
  id: z.string().uuid(), guestId: z.string().uuid(), title: z.string(), status: Status,
  companyAccountId: z.string().uuid().nullable(), agencyAccountId: z.string().uuid().nullable(), roomId: z.string().uuid().nullable(),
  requestedRoomType: z.string().nullable(), checkIn: z.string().nullable(), checkOut: z.string().nullable(),
  preferences: z.string().nullable(), quoteNotes: z.string().nullable(), notes: z.string().nullable(),
  pricingMode: z.enum(['manual', 'nightly']).nullable(), currency: z.string().nullable(),
  nightlyRateMinor: Minor.nullable(), totalMinor: Minor.nullable(), ...Timestamps,
});

async function tenantId(slug: string): Promise<string> {
  const organization = await getOrganizationBySlug(slug);
  if (!organization || !organization.activeModules.includes('crm') || !organization.activeModules.includes('hotel')) {
    throw new TRPCError({ code: 'NOT_FOUND', message: 'Hotel CRM not available' });
  }
  return organization.id;
}

/** Map safe database categories without exposing raw values from SQL error details. */
async function hotelResult<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    if (error instanceof RangeError) throw new TRPCError({ code: 'BAD_REQUEST', message: error.message });
    const failure = error !== null && typeof error === 'object' && 'cause' in error ? error.cause : error;
    const code = failure !== null && typeof failure === 'object' && 'code' in failure ? failure.code : undefined;
    if (code === '40001' || code === '40P01') throw new TRPCError({ code: 'CONFLICT', message: 'Hotel data changed concurrently; retry the operation' });
    if (code === '23P01') throw new TRPCError({ code: 'CONFLICT', message: 'Room reservations conflict with the configured hotel policy' });
    if (code === '23505') throw new TRPCError({ code: 'CONFLICT', message: 'Hotel record already exists' });
    if (code === '23503') throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid hotel association' });
    if (code === '23514') throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid hotel reservation or missing room-assignment policy' });
    throw error;
  }
}

function reservationFields(input: z.infer<typeof ReservationPatch>): Partial<HotelReservationFields> {
  const fields: Partial<HotelReservationFields> = {};
  if (input.guestId !== undefined) fields.guestId = input.guestId;
  if (input.title !== undefined) fields.title = input.title;
  if (input.status !== undefined) fields.status = input.status;
  if (input.companyAccountId !== undefined) fields.companyAccountId = input.companyAccountId;
  if (input.agencyAccountId !== undefined) fields.agencyAccountId = input.agencyAccountId;
  if (input.roomId !== undefined) fields.roomId = input.roomId;
  if (input.requestedRoomType !== undefined) fields.requestedRoomType = input.requestedRoomType;
  if (input.checkIn !== undefined) fields.checkIn = input.checkIn;
  if (input.checkOut !== undefined) fields.checkOut = input.checkOut;
  if (input.preferences !== undefined) fields.preferences = input.preferences;
  if (input.quoteNotes !== undefined) fields.quoteNotes = input.quoteNotes;
  if (input.notes !== undefined) fields.notes = input.notes;
  return fields;
}

async function associations(db: HubDb, tenant: string, fields: Partial<HotelReservationFields>): Promise<void> {
  if (fields.guestId !== undefined && !await getHotelGuest(db, tenant, fields.guestId)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid guest profile' });
  }
  for (const accountId of [fields.companyAccountId, fields.agencyAccountId]) {
    if (accountId && !await getCrmAccount(db, tenant, accountId)) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid company or agency' });
  }
  if (fields.roomId && !await getHotelRoom(db, tenant, fields.roomId)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid room' });
  }
}

function listFilters(input: z.infer<typeof List>) {
  return { limit: input.limit, offset: input.offset, ...(input.query !== undefined ? { query: input.query } : {}) };
}

export const hotelCrmRouter = router({
  settings: router({
    get: strictPermissionProcedure('crm.record.view').input(Tenant).output(SettingsOutput.nullable())
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, (db) => getHotelSettings(db, tenant));
      }),
    set: strictPermissionProcedure('crm.record.manage').input(Tenant.extend({
      pendingBlocksRoom: z.boolean(), currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional(),
    })).output(SettingsOutput)
      .mutation(async ({ input, ctx }) => hotelResult(async () => {
        if (input.currency) currencyMinorDigits(input.currency);
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const settings = await setHotelSettings(db, tenant, input.pendingBlocksRoom, input.currency);
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'hotel.settings.update', entityType: 'hotel_settings', entityId: tenant,
            payload: { fields: input.currency !== undefined ? ['pendingBlocksRoom', 'currency'] : ['pendingBlocksRoom'] } });
          return settings;
        });
      })),
  }),
  guests: router({
    list: strictPermissionProcedure('crm.record.view').input(List).output(z.array(GuestOutput.extend({ contactName: z.string() })))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, (db) => listHotelGuests(db, tenant, listFilters(input)));
      }),
    options: strictPermissionProcedure('crm.record.view').input(Tenant).output(z.array(z.object({ id: z.string().uuid(), contactName: z.string() })))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, (db) => listHotelGuestOptions(db, tenant));
      }),
    get: strictPermissionProcedure('crm.record.view').input(Id).output(GuestOutput)
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const record = await getHotelGuest(db, tenant, input.id);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Guest profile not found' });
          return record;
        });
      }),
    create: strictPermissionProcedure('crm.record.manage').input(Tenant.merge(GuestFields)).output(GuestOutput)
      .mutation(async ({ input, ctx }) => hotelResult(async () => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          if (!await getCrmContact(db, tenant, input.contactId)) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid guest contact' });
          const record = await createHotelGuest(db, tenant, { contactId: input.contactId, preferences: input.preferences ?? null });
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'hotel.guest.create', entityType: 'hotel_guest', entityId: record.id,
            payload: { fields: ['contactId', 'preferences'] } });
          return record;
        });
      })),
    update: strictPermissionProcedure('crm.record.manage').input(Id.merge(GuestFields.partial())).output(GuestOutput)
      .mutation(async ({ input, ctx }) => hotelResult(async () => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          if (!await getHotelGuest(db, tenant, input.id)) throw new TRPCError({ code: 'NOT_FOUND', message: 'Guest profile not found' });
          const fields: Partial<HotelGuestFields> = {};
          if (input.contactId !== undefined) {
            if (!await getCrmContact(db, tenant, input.contactId)) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Invalid guest contact' });
            fields.contactId = input.contactId;
          }
          if (input.preferences !== undefined) fields.preferences = input.preferences;
          const record = await updateHotelGuest(db, tenant, input.id, fields);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Guest profile not found' });
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'hotel.guest.update', entityType: 'hotel_guest', entityId: record.id,
            payload: { fields: Object.keys(fields) } });
          return record;
        });
      })),
  }),
  rooms: router({
    list: strictPermissionProcedure('crm.record.view').input(List).output(z.array(RoomOutput))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, (db) => listHotelRooms(db, tenant, listFilters(input)));
      }),
    options: strictPermissionProcedure('crm.record.view').input(Tenant).output(z.array(z.object({ id: z.string().uuid(), label: z.string(), roomType: z.string() })))
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, (db) => listHotelRoomOptions(db, tenant));
      }),
    get: strictPermissionProcedure('crm.record.view').input(Id).output(RoomOutput)
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const record = await getHotelRoom(db, tenant, input.id);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Room not found' });
          return record;
        });
      }),
    availability: strictPermissionProcedure('crm.record.view').input(StayDates.extend({ roomId: z.string().uuid() }))
      .output(z.object({ conflict: z.boolean() }))
      .query(async ({ input }) => hotelResult(async () => {
        validateHotelReservationDates({ status: 'confirmed', checkIn: input.checkIn, checkOut: input.checkOut });
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          if (!await getHotelRoom(db, tenant, input.roomId)) throw new TRPCError({ code: 'NOT_FOUND', message: 'Room not found' });
          return { conflict: await hasHotelRoomConflict(db, tenant, input.roomId, input.checkIn, input.checkOut, input.excludeId) };
        });
      })),
    availabilityForStay: strictPermissionProcedure('crm.record.view').input(StayDates)
      .output(z.object({ pendingBlocksRoom: z.boolean(), blockedRoomIds: z.array(z.string().uuid()) }).nullable())
      .query(async ({ input }) => hotelResult(async () => {
        validateHotelReservationDates({ status: 'confirmed', checkIn: input.checkIn, checkOut: input.checkOut });
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, (db) => getHotelRoomAvailability(db, tenant, input.checkIn, input.checkOut, input.excludeId));
      })),
    create: strictPermissionProcedure('crm.record.manage').input(Tenant.merge(RoomFields)).output(RoomOutput)
      .mutation(async ({ input, ctx }) => hotelResult(async () => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const record = await createHotelRoom(db, tenant, { label: input.label, roomType: input.roomType, notes: input.notes ?? null });
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'hotel.room.create', entityType: 'hotel_room', entityId: record.id,
            payload: { fields: ['label', 'roomType', 'notes'] } });
          return record;
        });
      })),
    update: strictPermissionProcedure('crm.record.manage').input(Id.merge(RoomFields.partial())).output(RoomOutput)
      .mutation(async ({ input, ctx }) => hotelResult(async () => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const fields: Partial<HotelRoomFields> = {};
          if (input.label !== undefined) fields.label = input.label;
          if (input.roomType !== undefined) fields.roomType = input.roomType;
          if (input.notes !== undefined) fields.notes = input.notes;
          const record = await updateHotelRoom(db, tenant, input.id, fields);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Room not found' });
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'hotel.room.update', entityType: 'hotel_room', entityId: record.id,
            payload: { fields: Object.keys(fields) } });
          return record;
        });
      })),
  }),
  reservations: router({
    list: strictPermissionProcedure('crm.record.view').input(List.extend({ status: Status.optional(), guestId: z.string().uuid().optional(), roomId: z.string().uuid().optional() }))
      .output(z.array(ReservationOutput)).query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, (db) => listHotelReservations(db, tenant, {
          ...listFilters(input), ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.guestId !== undefined ? { guestId: input.guestId } : {}), ...(input.roomId !== undefined ? { roomId: input.roomId } : {}),
        }));
      }),
    get: strictPermissionProcedure('crm.record.view').input(Id).output(ReservationOutput)
      .query(async ({ input }) => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const record = await getHotelReservation(db, tenant, input.id);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Reservation not found' });
          return record;
        });
      }),
    create: strictPermissionProcedure('crm.record.manage').input(Tenant.merge(ReservationFields)).output(ReservationOutput)
      .mutation(async ({ input, ctx }) => hotelResult(async () => {
        const fields: HotelReservationFields = { guestId: input.guestId, title: input.title, status: input.status, ...reservationFields(input) };
        validateHotelReservationDates(fields);
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          await associations(db, tenant, fields);
          const record = await createHotelReservation(db, tenant, fields);
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'hotel.reservation.create', entityType: 'hotel_reservation', entityId: record.id,
            payload: { fields: Object.keys(fields) } });
          return record;
        });
      })),
    update: strictPermissionProcedure('crm.record.manage').input(Id.merge(ReservationPatch)).output(ReservationOutput)
      .mutation(async ({ input, ctx }) => hotelResult(async () => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const existing = await getHotelReservationForUpdate(db, tenant, input.id);
          if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Reservation not found' });
          const fields = reservationFields(input);
          const combined = { ...existing, ...fields };
          validateHotelReservationDates(combined);
          await associations(db, tenant, fields);
          let quote: HotelQuoteSnapshot | undefined;
          if (existing.pricingMode === 'nightly' && (fields.checkIn !== undefined || fields.checkOut !== undefined)) {
            if (!existing.currency || existing.nightlyRateMinor === null) throw new RangeError('Stored nightly quote is incomplete');
            quote = calculateHotelQuote({ pricingMode: 'nightly', currency: existing.currency, nightlyRateMinor: existing.nightlyRateMinor,
              checkIn: combined.checkIn, checkOut: combined.checkOut });
          }
          const record = await updateHotelReservation(db, tenant, input.id, fields, quote);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Reservation not found' });
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'hotel.reservation.update', entityType: 'hotel_reservation', entityId: record.id,
            payload: { fields: [...Object.keys(fields), ...(quote ? ['totalMinor'] : [])] } });
          return record;
        });
      })),
    quote: strictPermissionProcedure('crm.record.manage').input(Id.extend({
      pricingMode: z.enum(['manual', 'nightly']), nightlyRateMinor: Minor.optional(), manualTotalMinor: Minor.optional(),
      expectedCurrency: z.string().regex(/^[A-Z]{3}$/),
    })).output(ReservationOutput)
      .mutation(async ({ input, ctx }) => hotelResult(async () => {
        const tenant = await tenantId(input.tenantSlug);
        return withTenant(tenant, async (db) => {
          const existing = await getHotelReservationForUpdate(db, tenant, input.id);
          if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Reservation not found' });
          const settings = await getHotelSettingsForUpdate(db, tenant);
          if (!settings?.currency) throw new RangeError('Configure the hotel currency before quoting');
          if (settings.currency !== input.expectedCurrency) throw new TRPCError({ code: 'CONFLICT', message: 'Hotel currency changed; review the quote currency' });
          const quote = calculateHotelQuote({ pricingMode: input.pricingMode, currency: settings.currency, checkIn: existing.checkIn, checkOut: existing.checkOut,
            ...(input.nightlyRateMinor !== undefined ? { nightlyRateMinor: input.nightlyRateMinor } : {}),
            ...(input.manualTotalMinor !== undefined ? { manualTotalMinor: input.manualTotalMinor } : {}),
          });
          const record = await updateHotelReservation(db, tenant, input.id, {}, quote);
          if (!record) throw new TRPCError({ code: 'NOT_FOUND', message: 'Reservation not found' });
          await audit(db, { tenantId: tenant, actorId: ctx.actorId, action: 'hotel.reservation.quote', entityType: 'hotel_reservation', entityId: record.id,
            payload: { fields: ['pricingMode', 'currency', 'nightlyRateMinor', 'totalMinor'] } });
          return record;
        });
      })),
  }),
});
