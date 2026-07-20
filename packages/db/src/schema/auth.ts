import { pgSchema, uuid, text, integer, timestamp } from 'drizzle-orm/pg-core';
import { user } from './user.js';

const hubSchema = pgSchema('hub');

/**
 * Auth.js v5 adapter tables (T-0105, ADR-006).
 *
 * NOT `@tenant` — a session/account belongs to a user, and a user may hold
 * memberships in multiple tenants (see `hub.membership`). RLS is enabled for
 * defense in depth but the policy is `service_role_only` (`USING (false)`):
 * no browser session ever queries these directly, only server code via
 * DATABASE_URL. Do NOT add these to rls-check's tenant_isolation registry —
 * see rls/check.ts SERVICE_ROLE_ONLY_TABLES for the equivalent assertion.
 */

export const account = hubSchema.table('account', {
  id:                uuid('id').primaryKey().defaultRandom(),
  userId:            uuid('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  type:              text('type').notNull(),
  provider:          text('provider').notNull(),
  providerAccountId: text('provider_account_id').notNull(),
  refreshToken:      text('refresh_token'),
  accessToken:       text('access_token'),
  expiresAt:         integer('expires_at'),
  tokenType:         text('token_type'),
  scope:             text('scope'),
  idToken:           text('id_token'),
  sessionState:      text('session_state'),
});

export const session = hubSchema.table('session', {
  id:           uuid('id').primaryKey().defaultRandom(),
  userId:       uuid('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  sessionToken: text('session_token').notNull().unique(),
  expiresAt:    timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt:    timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Account    = typeof account.$inferSelect;
export type NewAccount = typeof account.$inferInsert;
export type Session    = typeof session.$inferSelect;
export type NewSession = typeof session.$inferInsert;
