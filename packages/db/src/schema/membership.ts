import { text, uuid, timestamp, uniqueIndex, foreignKey } from 'drizzle-orm/pg-core';
import { hubSchema, organization } from './organization.js';
import { user } from './user.js';
import { role } from './role.js';

export const membership = hubSchema.table('membership', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  roleId: uuid('role_id').references(() => role.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  singleCompany: uniqueIndex('membership_single_company_user_unique').on(table.userId),
  tenantRole: foreignKey({
    name: 'membership_role_tenant_fk',
    columns: [table.roleId, table.tenantId],
    foreignColumns: [role.id, role.tenantId],
  }),
}));

export type Membership = typeof membership.$inferSelect;
export type NewMembership = typeof membership.$inferInsert;
