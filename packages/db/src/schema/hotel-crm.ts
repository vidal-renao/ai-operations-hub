import { sql } from 'drizzle-orm';
import { boolean, check, date, foreignKey, index, jsonb, numeric, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { hubSchema, organization } from './organization.js';
import { crmAccount, crmContact } from './crm.js';

export const HOTEL_RESERVATION_STATUSES = ['request', 'pending', 'confirmed', 'cancelled'] as const;
export type HotelReservationStatus = (typeof HOTEL_RESERVATION_STATUSES)[number];

export interface HotelPublicBookingSettings {
  currency: string;
  rates: Array<{ roomType: string; nightlyRateMinor: string }>;
}

/** An assigned room requires an explicitly configured hotel policy. */
export const hotelSettings = hubSchema.table('hotel_settings', {
  tenantId: uuid('tenant_id').primaryKey().references(() => organization.id, { onDelete: 'cascade' }),
  pendingBlocksRoom: boolean('pending_blocks_room').notNull(),
  currency: text('currency'),
  publicBooking: jsonb('public_booking').$type<HotelPublicBookingSettings>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  currency: check('hotel_settings_currency_check', sql`${table.currency} IS NULL OR ${table.currency} ~ '^[A-Z]{3}$'`),
}));

/** Hotel preferences extend the existing contact identity. */
export const hotelGuest = hubSchema.table('hotel_guest', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  contactId: uuid('contact_id').notNull(),
  preferences: text('preferences'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantIdentity: unique('hotel_guest_id_tenant_unique').on(table.id, table.tenantId),
  contactIdentity: unique('hotel_guest_contact_tenant_unique').on(table.contactId, table.tenantId),
  contact: foreignKey({
    name: 'hotel_guest_contact_tenant_fk', columns: [table.contactId, table.tenantId],
    foreignColumns: [crmContact.id, crmContact.tenantId],
  }).onDelete('restrict'),
  tenantCreated: index('hotel_guest_tenant_created_idx').on(table.tenantId, table.createdAt, table.id),
}));

export const hotelRoom = hubSchema.table('hotel_room', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  roomType: text('room_type').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantIdentity: unique('hotel_room_id_tenant_unique').on(table.id, table.tenantId),
  labelIdentity: unique('hotel_room_label_tenant_unique').on(table.label, table.tenantId),
  tenantCreated: index('hotel_room_tenant_created_idx').on(table.tenantId, table.createdAt, table.id),
}));

/** Requests and bookings share one record; pricing remains descriptive text. */
export const hotelReservation = hubSchema.table('hotel_reservation', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  guestId: uuid('guest_id').notNull(),
  webBookingKey: uuid('web_booking_key'),
  title: text('title').notNull(),
  status: text('status').$type<HotelReservationStatus>().notNull(),
  companyAccountId: uuid('company_account_id'),
  agencyAccountId: uuid('agency_account_id'),
  roomId: uuid('room_id'),
  requestedRoomType: text('requested_room_type'),
  checkIn: date('check_in', { mode: 'string' }),
  checkOut: date('check_out', { mode: 'string' }),
  preferences: text('preferences'),
  quoteNotes: text('quote_notes'),
  notes: text('notes'),
  pricingMode: text('pricing_mode').$type<'manual' | 'nightly'>(),
  currency: text('currency'),
  nightlyRateMinor: numeric('nightly_rate_minor'),
  totalMinor: numeric('total_minor'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  guest: foreignKey({
    name: 'hotel_reservation_guest_tenant_fk', columns: [table.guestId, table.tenantId],
    foreignColumns: [hotelGuest.id, hotelGuest.tenantId],
  }).onDelete('restrict'),
  room: foreignKey({
    name: 'hotel_reservation_room_tenant_fk', columns: [table.roomId, table.tenantId],
    foreignColumns: [hotelRoom.id, hotelRoom.tenantId],
  }).onDelete('restrict'),
  company: foreignKey({
    name: 'hotel_reservation_company_tenant_fk', columns: [table.companyAccountId, table.tenantId],
    foreignColumns: [crmAccount.id, crmAccount.tenantId],
  }).onDelete('restrict'),
  agency: foreignKey({
    name: 'hotel_reservation_agency_tenant_fk', columns: [table.agencyAccountId, table.tenantId],
    foreignColumns: [crmAccount.id, crmAccount.tenantId],
  }).onDelete('restrict'),
  status: check('hotel_reservation_status_check', sql`${table.status} IN ('request', 'pending', 'confirmed', 'cancelled')`),
  dates: check('hotel_reservation_dates_check', sql`
    (${table.checkIn} IS NULL AND ${table.checkOut} IS NULL AND ${table.status} IN ('request', 'cancelled')) OR
    (${table.checkIn} IS NOT NULL AND ${table.checkOut} IS NOT NULL AND ${table.checkOut} > ${table.checkIn})
  `),
  quote: check('hotel_reservation_quote_check', sql`COALESCE((
    (${table.pricingMode} IS NULL AND ${table.currency} IS NULL AND ${table.nightlyRateMinor} IS NULL AND ${table.totalMinor} IS NULL) OR
    (${table.pricingMode} = 'manual' AND ${table.currency} ~ '^[A-Z]{3}$' AND ${table.currency} IS NOT NULL AND ${table.totalMinor} IS NOT NULL AND ${table.nightlyRateMinor} IS NULL) OR
    (${table.pricingMode} = 'nightly' AND ${table.currency} ~ '^[A-Z]{3}$' AND ${table.currency} IS NOT NULL AND ${table.totalMinor} IS NOT NULL AND ${table.nightlyRateMinor} IS NOT NULL AND ${table.checkIn} IS NOT NULL AND ${table.checkOut} IS NOT NULL AND ${table.totalMinor} = ${table.nightlyRateMinor} * (${table.checkOut} - ${table.checkIn}))
  ), false)`),
  nightlyRate: check('hotel_reservation_nightly_rate_check', sql`${table.nightlyRateMinor} IS NULL OR (${table.nightlyRateMinor} >= 0 AND ${table.nightlyRateMinor} = trunc(${table.nightlyRateMinor}) AND ${table.nightlyRateMinor} <= 99999999999999999999)`),
  total: check('hotel_reservation_total_check', sql`${table.totalMinor} IS NULL OR (${table.totalMinor} >= 0 AND ${table.totalMinor} = trunc(${table.totalMinor}) AND ${table.totalMinor} <= 99999999999999999999)`),
  tenantCreated: index('hotel_reservation_tenant_created_idx').on(table.tenantId, table.createdAt, table.id),
  webBookingKey: uniqueIndex('hotel_reservation_web_booking_key_idx').on(table.tenantId, table.webBookingKey).where(sql`${table.webBookingKey} IS NOT NULL`),
  tenantRoomDates: index('hotel_reservation_tenant_room_dates_idx').on(table.tenantId, table.roomId, table.checkIn, table.checkOut),
}));

export type HotelSettings = typeof hotelSettings.$inferSelect;
export type HotelGuest = typeof hotelGuest.$inferSelect;
export type HotelRoom = typeof hotelRoom.$inferSelect;
export type HotelReservation = typeof hotelReservation.$inferSelect;
