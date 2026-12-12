import { smallint, uuid, timestamp } from 'drizzle-orm/pg-core';
import { hubSchema, organization } from './organization.js';
import { user } from './user.js';

/** Per-tenant editable settings (spec 0015, hub_024). One row per tenant; no row = defaults. CHECK ranges live in the migration. */
export const orgSetting = hubSchema.table('org_setting', {
  tenantId: uuid('tenant_id').primaryKey().references(() => organization.id, { onDelete: 'cascade' }),
  invitationTtlDays: smallint('invitation_ttl_days').notNull().default(14),
  invitationMaxPending: smallint('invitation_max_pending').notNull().default(100),
  updatedBy: uuid('updated_by').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type OrgSetting = typeof orgSetting.$inferSelect;
export type NewOrgSetting = typeof orgSetting.$inferInsert;
