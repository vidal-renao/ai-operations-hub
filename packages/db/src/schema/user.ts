import { text, uuid, timestamp } from 'drizzle-orm/pg-core';
import { hubSchema } from './organization.js';

export const user = hubSchema.table('user', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  name: text('name'),
  avatarUrl: text('avatar_url'),
  locale: text('locale').notNull().default('en'),
  /** Managed Supabase Auth identity id (auth.users.id). Passwords never live in hub.*. */
  authUserId: uuid('auth_user_id'),
  /** @deprecated superseded by provider/providerAccountId (T-0105, ADR-006); kept one release. */
  ssoSubject: text('sso_subject'),
  /** Legacy/optional enterprise IdP metadata retained for safe ADR-006 rollback. */
  provider: text('provider'),
  providerAccountId: text('provider_account_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof user.$inferSelect;
export type NewUser = typeof user.$inferInsert;
