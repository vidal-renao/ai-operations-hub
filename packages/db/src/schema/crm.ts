import { boolean, foreignKey, index, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { hubSchema, organization } from './organization.js';

export const crmAccount = hubSchema.table('crm_account', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantIdentity: unique('crm_account_id_tenant_unique').on(table.id, table.tenantId),
  tenantCreated: index('crm_account_tenant_created_idx').on(table.tenantId, table.createdAt, table.id),
}));

export const crmContact = hubSchema.table('crm_contact', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  notes: text('notes'),
  accountId: uuid('account_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantIdentity: unique('crm_contact_id_tenant_unique').on(table.id, table.tenantId),
  account: foreignKey({
    name: 'crm_contact_account_tenant_fk',
    columns: [table.accountId, table.tenantId],
    foreignColumns: [crmAccount.id, crmAccount.tenantId],
  }).onDelete('restrict'),
  tenantCreated: index('crm_contact_tenant_created_idx').on(table.tenantId, table.createdAt, table.id),
  tenantAccount: index('crm_contact_tenant_account_idx').on(table.tenantId, table.accountId),
}));

export type CrmAccount = typeof crmAccount.$inferSelect;
export type NewCrmAccount = typeof crmAccount.$inferInsert;
export type CrmContact = typeof crmContact.$inferSelect;
export type NewCrmContact = typeof crmContact.$inferInsert;

/** Initial opportunity record. Pipeline stages and monetary fields remain undecided. */
export const crmDeal = hubSchema.table('crm_deal', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  notes: text('notes'),
  accountId: uuid('account_id'),
  contactId: uuid('contact_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantIdentity: unique('crm_deal_id_tenant_unique').on(table.id, table.tenantId),
  account: foreignKey({
    name: 'crm_deal_account_tenant_fk',
    columns: [table.accountId, table.tenantId],
    foreignColumns: [crmAccount.id, crmAccount.tenantId],
  }).onDelete('restrict'),
  contact: foreignKey({
    name: 'crm_deal_contact_tenant_fk',
    columns: [table.contactId, table.tenantId],
    foreignColumns: [crmContact.id, crmContact.tenantId],
  }).onDelete('restrict'),
  tenantCreated: index('crm_deal_tenant_created_idx').on(table.tenantId, table.createdAt, table.id),
}));

/** A due date is a visible reminder only. This table does not schedule external alerts. */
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

export type CrmDeal = typeof crmDeal.$inferSelect;
export type NewCrmDeal = typeof crmDeal.$inferInsert;
export type CrmTask = typeof crmTask.$inferSelect;
export type NewCrmTask = typeof crmTask.$inferInsert;
