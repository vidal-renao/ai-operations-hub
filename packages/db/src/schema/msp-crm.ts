import { foreignKey, index, integer, numeric, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { hubSchema, organization } from './organization.js';
import { crmAccount } from './crm.js';

export type MspSlaMode = 'business_hours' | 'continuous' | 'record_only';
export type MspQuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected';
export type MspPricingMode = 'lines' | 'manual';

/** Currency must be chosen by the company before its first quote. */
export const mspSettings = hubSchema.table('msp_settings', {
  tenantId: uuid('tenant_id').primaryKey().references(() => organization.id, { onDelete: 'cascade' }),
  currency: text('currency').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mspContract = hubSchema.table('msp_contract', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').notNull(),
  title: text('title').notNull(),
  notes: text('notes'),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  renewsAt: timestamp('renews_at', { withTimezone: true }),
  slaMode: text('sla_mode').$type<MspSlaMode>().notNull(),
  responseLowMinutes: integer('response_low_minutes'),
  responseMediumMinutes: integer('response_medium_minutes'),
  responseHighMinutes: integer('response_high_minutes'),
  responseCriticalMinutes: integer('response_critical_minutes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantIdentity: unique('msp_contract_id_tenant_unique').on(table.id, table.tenantId),
  account: foreignKey({
    name: 'msp_contract_account_tenant_fk',
    columns: [table.accountId, table.tenantId],
    foreignColumns: [crmAccount.id, crmAccount.tenantId],
  }).onDelete('restrict'),
  tenantCreated: index('msp_contract_tenant_created_idx').on(table.tenantId, table.createdAt, table.id),
  tenantRenewal: index('msp_contract_tenant_renews_idx').on(table.tenantId, table.renewsAt),
}));

/** Exact minor-unit totals; lines or manual amount, with no tax or discount rules yet. */
export const mspQuote = hubSchema.table('msp_quote', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').notNull(),
  title: text('title').notNull(),
  notes: text('notes'),
  currency: text('currency').notNull(),
  status: text('status').$type<MspQuoteStatus>().notNull().default('draft'),
  pricingMode: text('pricing_mode').$type<MspPricingMode>().notNull(),
  totalMinor: numeric('total_minor', { precision: 20, scale: 0 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantIdentity: unique('msp_quote_id_tenant_unique').on(table.id, table.tenantId),
  account: foreignKey({
    name: 'msp_quote_account_tenant_fk',
    columns: [table.accountId, table.tenantId],
    foreignColumns: [crmAccount.id, crmAccount.tenantId],
  }).onDelete('restrict'),
  tenantCreated: index('msp_quote_tenant_created_idx').on(table.tenantId, table.createdAt, table.id),
}));

export const mspQuoteLine = hubSchema.table('msp_quote_line', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  quoteId: uuid('quote_id').notNull(),
  position: integer('position').notNull(),
  description: text('description').notNull(),
  quantity: numeric('quantity', { precision: 18, scale: 4 }).notNull(),
  unitPriceMinor: numeric('unit_price_minor', { precision: 20, scale: 0 }).notNull(),
  lineTotalMinor: numeric('line_total_minor', { precision: 20, scale: 0 }).notNull(),
}, (table) => ({
  quote: foreignKey({
    name: 'msp_quote_line_quote_tenant_fk',
    columns: [table.quoteId, table.tenantId],
    foreignColumns: [mspQuote.id, mspQuote.tenantId],
  }).onDelete('cascade'),
  quotePosition: unique('msp_quote_line_position_unique').on(table.quoteId, table.position),
  tenantQuote: index('msp_quote_line_tenant_quote_idx').on(table.tenantId, table.quoteId),
}));

export type MspSettings = typeof mspSettings.$inferSelect;
export type MspContract = typeof mspContract.$inferSelect;
export type MspQuote = typeof mspQuote.$inferSelect;
export type MspQuoteLine = typeof mspQuoteLine.$inferSelect;
