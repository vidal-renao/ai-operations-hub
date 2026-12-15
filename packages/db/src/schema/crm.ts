import { pgSchema, text, uuid, timestamp, date, numeric, index, check, unique, foreignKey, boolean } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { organization } from './organization.js';

const hubSchema = pgSchema('hub');

/** OQ-003 A: closed global enum, enforced by a CHECK in the DB (FR-CRM-07 AC3). */
export const CRM_DEAL_STAGES = ['lead', 'qualified', 'proposal', 'negotiation', 'won', 'lost'] as const;
export type CrmDealStage = (typeof CRM_DEAL_STAGES)[number];

/** OQ-004 A: numeric(14,2), >= 0, max 999999999999.99. */
export const CRM_DEAL_AMOUNT_MAX = '999999999999.99';

// ── crm_account ───────────────────────────────────────────────────────────────
export const crmAccount = hubSchema.table('crm_account', {
  id:        uuid('id').primaryKey().defaultRandom(),
  tenantId:  uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  name:      text('name').notNull(),
  email:     text('email'),
  industry:  text('industry'),
  website:   text('website'),
  phone:     text('phone'),
  notes:     text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdentity: unique('crm_account_id_tenant_unique').on(t.id, t.tenantId),
  tenantIdx: index('crm_account_tenant_idx').on(t.tenantId),
}));

// ── crm_contact ───────────────────────────────────────────────────────────────
// PII: first_name, last_name, email, phone. No owner FK (T-1053 pending).
export const crmContact = hubSchema.table('crm_contact', {
  id:        uuid('id').primaryKey().defaultRandom(),
  tenantId:  uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  firstName: text('first_name').notNull(),
  lastName:  text('last_name').notNull(),
  name:      text('name').notNull().default(''),
  email:     text('email'),
  phone:     text('phone'),
  jobTitle:  text('job_title'),
  notes:     text('notes'),
  accountId: uuid('account_id').references(() => crmAccount.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdentity: unique('crm_contact_id_tenant_unique').on(t.id, t.tenantId),
  tenantIdx:  index('crm_contact_tenant_idx').on(t.tenantId),
  accountIdx: index('crm_contact_account_idx').on(t.accountId),
}));

// ── crm_deal ──────────────────────────────────────────────────────────────────
// owner_id intentionally absent (type/FK pending T-1053 + OQ-006).
export const crmDeal = hubSchema.table('crm_deal', {
  id:                uuid('id').primaryKey().defaultRandom(),
  tenantId:          uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  title:             text('title').notNull(),
  notes:             text('notes'),
  accountId:         uuid('account_id').notNull().references(() => crmAccount.id, { onDelete: 'restrict' }),
  contactId:         uuid('contact_id').references(() => crmContact.id, { onDelete: 'set null' }),
  stage:             text('stage').$type<CrmDealStage>().notNull().default('lead'),
  amount:            numeric('amount', { precision: 14, scale: 2 }).notNull().default('0'),
  currency:          text('currency').notNull(),
  expectedCloseDate: date('expected_close_date'),
  createdAt:         timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:         timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  tenantIdentity: unique('crm_deal_id_tenant_unique').on(t.id, t.tenantId),
  tenantIdx:  index('crm_deal_tenant_idx').on(t.tenantId),
  accountIdx: index('crm_deal_account_idx').on(t.accountId),
  contactIdx: index('crm_deal_contact_idx').on(t.contactId).where(sql`${t.contactId} IS NOT NULL`),
  stageCheck: check(
    'crm_deal_stage_check',
    sql`${t.stage} IN ('lead','qualified','proposal','negotiation','won','lost')`,
  ),
  amountCheck: check(
    'crm_deal_amount_check',
    sql`${t.amount} >= 0 AND ${t.amount} <= 999999999999.99`,
  ),
  currencyCheck: check('crm_deal_currency_check', sql`${t.currency} ~ '^[A-Z]{3}$'`),
}));

/** Reminder record scoped to the same tenant as its related opportunity. */
export const crmTask = hubSchema.table('crm_task', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  notes: text('notes'),
  dueAt: timestamp('due_at', { withTimezone: true }),
  completed: boolean('completed').notNull().default(false),
  dealId: uuid('deal_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantIdentity: unique('crm_task_id_tenant_unique').on(table.id, table.tenantId),
  deal: foreignKey({
    name: 'crm_task_deal_tenant_fk',
    columns: [table.dealId, table.tenantId],
    foreignColumns: [crmDeal.id, crmDeal.tenantId],
  }).onDelete('restrict'),
  tenantCreated: index('crm_task_tenant_created_idx').on(table.tenantId, table.createdAt, table.id),
  tenantDue: index('crm_task_tenant_due_idx').on(table.tenantId, table.dueAt),
}));

export type CrmAccount    = typeof crmAccount.$inferSelect;
export type NewCrmAccount = typeof crmAccount.$inferInsert;
export type CrmContact    = typeof crmContact.$inferSelect;
export type NewCrmContact = typeof crmContact.$inferInsert;
export type CrmDeal    = typeof crmDeal.$inferSelect;
export type NewCrmDeal = typeof crmDeal.$inferInsert;
export type CrmTask = typeof crmTask.$inferSelect;
export type NewCrmTask = typeof crmTask.$inferInsert;
