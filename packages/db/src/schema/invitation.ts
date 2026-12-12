import { text, uuid, timestamp } from 'drizzle-orm/pg-core';
import { hubSchema, organization } from './organization.js';
import { role } from './role.js';
import { user } from './user.js';

/** Invitation to join a tenant (spec 0011). `status`: pending | accepted | revoked | expired (CHECK in hub_023). */
export const invitation = hubSchema.table('invitation', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  /** Lowercase, trimmed (CHECK in the database). */
  email: text('email').notNull(),
  roleId: uuid('role_id').references(() => role.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('pending'),
  expectedEntraTid: uuid('expected_entra_tid'),
  invitedBy: uuid('invited_by').references(() => user.id, { onDelete: 'set null' }),
  acceptedByUserId: uuid('accepted_by_user_id').references(() => user.id, { onDelete: 'set null' }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Invitation = typeof invitation.$inferSelect;
export type NewInvitation = typeof invitation.$inferInsert;
