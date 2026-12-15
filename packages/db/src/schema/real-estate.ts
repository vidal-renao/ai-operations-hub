import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { hubSchema, organization } from './organization.js';
import { crmContact } from './crm.js';

function timestamps() {
  return {
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  };
}

export const realEstateSettings = hubSchema.table(
  'real_estate_settings',
  {
    tenantId: uuid('tenant_id')
      .primaryKey()
      .references(() => organization.id, { onDelete: 'cascade' }),
    currency: text('currency').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    currencyFormat: check(
      'real_estate_settings_currency_check',
      sql`${table.currency} ~ '^[A-Z]{3}$'`,
    ),
  }),
);

export const realEstateProperty = hubSchema.table(
  'real_estate_property',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    address: text('address'),
    propertyType: text('property_type'),
    bedrooms: integer('bedrooms'),
    notes: text('notes'),
    ownerContactId: uuid('owner_contact_id'),
    priceMinor: text('price_minor'),
    currency: text('currency'),
    ...timestamps(),
  },
  (table) => ({
    tenantIdentity: unique('real_estate_property_id_tenant_unique').on(table.id, table.tenantId),
    owner: foreignKey({
      name: 'real_estate_property_owner_tenant_fk',
      columns: [table.ownerContactId, table.tenantId],
      foreignColumns: [crmContact.id, crmContact.tenantId],
    }).onDelete('restrict'),
    bedrooms: check(
      'real_estate_property_bedrooms_check',
      sql`${table.bedrooms} IS NULL OR ${table.bedrooms} >= 0`,
    ),
    price: check(
      'real_estate_property_price_check',
      sql`(${table.priceMinor} IS NULL AND ${table.currency} IS NULL) OR (${table.priceMinor} IS NOT NULL AND ${table.currency} IS NOT NULL AND ${table.priceMinor} ~ '^(0|[1-9][0-9]{0,19})$' AND ${table.currency} ~ '^[A-Z]{3}$')`,
    ),
    tenantCreated: index('real_estate_property_tenant_created_idx').on(
      table.tenantId,
      table.createdAt,
      table.id,
    ),
  }),
);

export const realEstateProspect = hubSchema.table(
  'real_estate_prospect',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').notNull(),
    location: text('location'),
    propertyType: text('property_type'),
    minBedrooms: integer('min_bedrooms'),
    budgetMinMinor: text('budget_min_minor'),
    budgetMaxMinor: text('budget_max_minor'),
    currency: text('currency'),
    notes: text('notes'),
    ...timestamps(),
  },
  (table) => ({
    contact: foreignKey({
      name: 'real_estate_prospect_contact_tenant_fk',
      columns: [table.contactId, table.tenantId],
      foreignColumns: [crmContact.id, crmContact.tenantId],
    }).onDelete('restrict'),
    bedrooms: check(
      'real_estate_prospect_bedrooms_check',
      sql`${table.minBedrooms} IS NULL OR ${table.minBedrooms} >= 0`,
    ),
    minBudget: check(
      'real_estate_prospect_min_budget_check',
      sql`${table.budgetMinMinor} IS NULL OR ${table.budgetMinMinor} ~ '^(0|[1-9][0-9]{0,19})$'`,
    ),
    maxBudget: check(
      'real_estate_prospect_max_budget_check',
      sql`${table.budgetMaxMinor} IS NULL OR ${table.budgetMaxMinor} ~ '^(0|[1-9][0-9]{0,19})$'`,
    ),
    budgetRange: check(
      'real_estate_prospect_budget_range_check',
      sql`${table.budgetMinMinor} IS NULL OR ${table.budgetMaxMinor} IS NULL OR ${table.budgetMinMinor}::numeric <= ${table.budgetMaxMinor}::numeric`,
    ),
    currency: check(
      'real_estate_prospect_currency_check',
      sql`(${table.budgetMinMinor} IS NULL AND ${table.budgetMaxMinor} IS NULL AND ${table.currency} IS NULL) OR ((${table.budgetMinMinor} IS NOT NULL OR ${table.budgetMaxMinor} IS NOT NULL) AND ${table.currency} IS NOT NULL AND ${table.currency} ~ '^[A-Z]{3}$')`,
    ),
    tenantCreated: index('real_estate_prospect_tenant_created_idx').on(
      table.tenantId,
      table.createdAt,
      table.id,
    ),
  }),
);

export const realEstateVisit = hubSchema.table(
  'real_estate_visit',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id').notNull(),
    contactId: uuid('contact_id').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    notes: text('notes'),
    ...timestamps(),
  },
  (table) => ({
    property: foreignKey({
      name: 'real_estate_visit_property_tenant_fk',
      columns: [table.propertyId, table.tenantId],
      foreignColumns: [realEstateProperty.id, realEstateProperty.tenantId],
    }).onDelete('restrict'),
    contact: foreignKey({
      name: 'real_estate_visit_contact_tenant_fk',
      columns: [table.contactId, table.tenantId],
      foreignColumns: [crmContact.id, crmContact.tenantId],
    }).onDelete('restrict'),
    tenantDate: index('real_estate_visit_tenant_date_idx').on(
      table.tenantId,
      table.startsAt,
      table.id,
    ),
  }),
);

export const realEstateOffer = hubSchema.table(
  'real_estate_offer',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id').notNull(),
    contactId: uuid('contact_id').notNull(),
    amountMinor: text('amount_minor').notNull(),
    currency: text('currency').notNull(),
    status: text('status')
      .$type<'registered' | 'accepted' | 'rejected'>()
      .notNull()
      .default('registered'),
    notes: text('notes'),
    ...timestamps(),
  },
  (table) => ({
    propertyIdentity: unique('real_estate_offer_property_tenant_unique').on(
      table.id,
      table.tenantId,
      table.propertyId,
    ),
    property: foreignKey({
      name: 'real_estate_offer_property_tenant_fk',
      columns: [table.propertyId, table.tenantId],
      foreignColumns: [realEstateProperty.id, realEstateProperty.tenantId],
    }).onDelete('restrict'),
    contact: foreignKey({
      name: 'real_estate_offer_contact_tenant_fk',
      columns: [table.contactId, table.tenantId],
      foreignColumns: [crmContact.id, crmContact.tenantId],
    }).onDelete('restrict'),
    amount: check(
      'real_estate_offer_amount_check',
      sql`${table.amountMinor} ~ '^(0|[1-9][0-9]{0,19})$'`,
    ),
    currency: check('real_estate_offer_currency_check', sql`${table.currency} ~ '^[A-Z]{3}$'`),
    status: check(
      'real_estate_offer_status_check',
      sql`${table.status} IN ('registered', 'accepted', 'rejected')`,
    ),
    tenantCreated: index('real_estate_offer_tenant_created_idx').on(
      table.tenantId,
      table.createdAt,
      table.id,
    ),
  }),
);

export const realEstateOperation = hubSchema.table(
  'real_estate_operation',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    propertyId: uuid('property_id').notNull(),
    contactId: uuid('contact_id'),
    offerId: uuid('offer_id'),
    status: text('status').$type<'open' | 'closed' | 'cancelled'>().notNull().default('open'),
    notes: text('notes'),
    ...timestamps(),
  },
  (table) => ({
    property: foreignKey({
      name: 'real_estate_operation_property_tenant_fk',
      columns: [table.propertyId, table.tenantId],
      foreignColumns: [realEstateProperty.id, realEstateProperty.tenantId],
    }).onDelete('restrict'),
    contact: foreignKey({
      name: 'real_estate_operation_contact_tenant_fk',
      columns: [table.contactId, table.tenantId],
      foreignColumns: [crmContact.id, crmContact.tenantId],
    }).onDelete('restrict'),
    offer: foreignKey({
      name: 'real_estate_operation_offer_property_tenant_fk',
      columns: [table.offerId, table.tenantId, table.propertyId],
      foreignColumns: [realEstateOffer.id, realEstateOffer.tenantId, realEstateOffer.propertyId],
    }).onDelete('restrict'),
    status: check(
      'real_estate_operation_status_check',
      sql`${table.status} IN ('open', 'closed', 'cancelled')`,
    ),
    tenantCreated: index('real_estate_operation_tenant_created_idx').on(
      table.tenantId,
      table.createdAt,
      table.id,
    ),
  }),
);

export type RealEstateSettings = typeof realEstateSettings.$inferSelect;
export type RealEstateProperty = typeof realEstateProperty.$inferSelect;
export type RealEstateProspect = typeof realEstateProspect.$inferSelect;
export type RealEstateVisit = typeof realEstateVisit.$inferSelect;
export type RealEstateOffer = typeof realEstateOffer.$inferSelect;
export type RealEstateOperation = typeof realEstateOperation.$inferSelect;
