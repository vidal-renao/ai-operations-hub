import { foreignKey, index, pgSchema, text, uuid, timestamp, jsonb, unique } from 'drizzle-orm/pg-core';
import { organization } from './organization.js';
import { crmAccount } from './crm.js';
import { mspContract } from './msp-crm.js';

const hubSchema = pgSchema('hub');

export const itsmAsset = hubSchema.table('itsm_asset', {
  id:           uuid('id').primaryKey().defaultRandom(),
  tenantId:     uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  name:         text('name').notNull(),
  type:         text('type').notNull().default('other'),
  serialNumber: text('serial_number'),
  status:       text('status').notNull().default('active'),
  assignedTo:   text('assigned_to'),
  accountId:    uuid('account_id'),
  createdAt:    timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:    timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantIdentity: unique('itsm_asset_id_tenant_unique').on(table.id, table.tenantId),
  customer: foreignKey({
    name: 'itsm_asset_account_tenant_fk',
    columns: [table.accountId, table.tenantId],
    foreignColumns: [crmAccount.id, crmAccount.tenantId],
  }).onDelete('restrict'),
  tenantAccount: index('itsm_asset_tenant_account_idx').on(table.tenantId, table.accountId),
}));

export const itsmTicket = hubSchema.table('itsm_ticket', {
  id:           uuid('id').primaryKey().defaultRandom(),
  tenantId:     uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  ticketNumber: text('ticket_number').notNull(),
  title:        text('title').notNull(),
  description:  text('description'),
  status:       text('status').notNull().default('open'),
  priority:     text('priority').notNull().default('medium'),
  assigneeId:   text('assignee_id'),
  assetId:      uuid('asset_id').references(() => itsmAsset.id, { onDelete: 'set null' }),
  contractId:   uuid('contract_id'),
  createdBy:    text('created_by').notNull().default('system'),
  createdAt:    timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:    timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  contract: foreignKey({
    name: 'itsm_ticket_contract_tenant_fk',
    columns: [table.contractId, table.tenantId],
    foreignColumns: [mspContract.id, mspContract.tenantId],
  }).onDelete('restrict'),
  assetTenant: foreignKey({
    name: 'itsm_ticket_asset_tenant_fk',
    columns: [table.assetId, table.tenantId],
    foreignColumns: [itsmAsset.id, itsmAsset.tenantId],
  }).onDelete('restrict'),
  tenantContract: index('itsm_ticket_tenant_contract_idx').on(table.tenantId, table.contractId),
}));

export const itsmComment = hubSchema.table('itsm_comment', {
  id:        uuid('id').primaryKey().defaultRandom(),
  tenantId:  uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  ticketId:  uuid('ticket_id').notNull().references(() => itsmTicket.id, { onDelete: 'cascade' }),
  authorId:  text('author_id').notNull().default('system'),
  body:      text('body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = hubSchema.table('audit_log', {
  id:         uuid('id').primaryKey().defaultRandom(),
  tenantId:   uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  actorId:    text('actor_id'),
  action:     text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId:   text('entity_id').notNull(),
  payload:    jsonb('payload'),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type ItsmAsset    = typeof itsmAsset.$inferSelect;
export type NewItsmAsset = typeof itsmAsset.$inferInsert;
export type ItsmTicket    = typeof itsmTicket.$inferSelect;
export type NewItsmTicket = typeof itsmTicket.$inferInsert;
export type ItsmComment    = typeof itsmComment.$inferSelect;
export type NewItsmComment = typeof itsmComment.$inferInsert;
export type AuditLog    = typeof auditLog.$inferSelect;
export type NewAuditLog = typeof auditLog.$inferInsert;
