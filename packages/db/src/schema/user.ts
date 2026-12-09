import { sql } from 'drizzle-orm';
import { text, uuid, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { hubSchema } from './organization.js';

export const user = hubSchema.table('user', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  name: text('name'),
  avatarUrl: text('avatar_url'),
  locale: text('locale').notNull().default('en'),
  /** @deprecated superseded by provider/providerAccountId (T-0105, ADR-006); kept one release. */
  ssoSubject: text('sso_subject'),
  /** IdP name, e.g. 'entra-id' (T-0105). Null for users not yet linked to an IdP. */
  provider: text('provider'),
  /** The IdP's stable subject/oid. Unique with `provider` (partial index, migration 012). */
  providerAccountId: text('provider_account_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  supabaseIdentity: uniqueIndex('user_supabase_identity_unique')
    .on(table.provider, table.providerAccountId)
    .where(sql`${table.provider} = 'supabase'`),
}));

export type User = typeof user.$inferSelect;
export type NewUser = typeof user.$inferInsert;
