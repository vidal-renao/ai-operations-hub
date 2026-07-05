import { text, uuid, timestamp } from 'drizzle-orm/pg-core';
import { hubSchema } from './organization.js';

export const user = hubSchema.table('user', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  name: text('name'),
  avatarUrl: text('avatar_url'),
  locale: text('locale').notNull().default('en'),
  ssoSubject: text('sso_subject'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof user.$inferSelect;
export type NewUser = typeof user.$inferInsert;
