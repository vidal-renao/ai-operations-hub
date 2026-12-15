import { sql } from 'drizzle-orm';
import { check, foreignKey, index, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { hubSchema, organization } from './organization.js';
import { crmAccount, crmContact, crmDeal, crmTask } from './crm.js';
import { document } from './document.js';

/** Existing documents associated with exactly one common CRM record. */
export const crmDocumentLink = hubSchema.table('crm_document_link', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  documentId: uuid('document_id').notNull(),
  accountId: uuid('account_id'),
  contactId: uuid('contact_id'),
  dealId: uuid('deal_id'),
  taskId: uuid('task_id'),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  oneTarget: check('crm_document_link_one_target_check', sql`num_nonnulls(${table.accountId}, ${table.contactId}, ${table.dealId}, ${table.taskId}) = 1`),
  document: foreignKey({
    name: 'crm_document_link_document_tenant_fk',
    columns: [table.documentId, table.tenantId],
    foreignColumns: [document.id, document.tenantId],
  }).onDelete('cascade'),
  account: foreignKey({
    name: 'crm_document_link_account_tenant_fk',
    columns: [table.accountId, table.tenantId],
    foreignColumns: [crmAccount.id, crmAccount.tenantId],
  }).onDelete('restrict'),
  contact: foreignKey({
    name: 'crm_document_link_contact_tenant_fk',
    columns: [table.contactId, table.tenantId],
    foreignColumns: [crmContact.id, crmContact.tenantId],
  }).onDelete('restrict'),
  deal: foreignKey({
    name: 'crm_document_link_deal_tenant_fk',
    columns: [table.dealId, table.tenantId],
    foreignColumns: [crmDeal.id, crmDeal.tenantId],
  }).onDelete('restrict'),
  task: foreignKey({
    name: 'crm_document_link_task_tenant_fk',
    columns: [table.taskId, table.tenantId],
    foreignColumns: [crmTask.id, crmTask.tenantId],
  }).onDelete('restrict'),
  uniqueAccountLink: unique('crm_document_link_account_unique').on(table.tenantId, table.documentId, table.accountId),
  uniqueContactLink: unique('crm_document_link_contact_unique').on(table.tenantId, table.documentId, table.contactId),
  uniqueDealLink: unique('crm_document_link_deal_unique').on(table.tenantId, table.documentId, table.dealId),
  uniqueTaskLink: unique('crm_document_link_task_unique').on(table.tenantId, table.documentId, table.taskId),
  tenantAccount: index('crm_document_link_tenant_account_idx').on(table.tenantId, table.accountId, table.createdAt, table.id),
  tenantContact: index('crm_document_link_tenant_contact_idx').on(table.tenantId, table.contactId, table.createdAt, table.id),
  tenantDeal: index('crm_document_link_tenant_deal_idx').on(table.tenantId, table.dealId, table.createdAt, table.id),
  tenantTask: index('crm_document_link_tenant_task_idx').on(table.tenantId, table.taskId, table.createdAt, table.id),
}));

export type CrmDocumentLink = typeof crmDocumentLink.$inferSelect;
export type NewCrmDocumentLink = typeof crmDocumentLink.$inferInsert;
