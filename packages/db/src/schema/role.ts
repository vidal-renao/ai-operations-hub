import { text, uuid, timestamp, unique } from 'drizzle-orm/pg-core';
import { hubSchema, organization } from './organization.js';

export const role = hubSchema.table('role', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  permissions: text('permissions').array().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantIdentity: unique('role_id_tenant_unique').on(table.id, table.tenantId),
}));

export type Role = typeof role.$inferSelect;
export type NewRole = typeof role.$inferInsert;
