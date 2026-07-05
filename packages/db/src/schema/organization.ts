import { pgSchema, text, uuid, timestamp } from 'drizzle-orm/pg-core';

export const hubSchema = pgSchema('hub');

export const organization = hubSchema.table('organization', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  industry: text('industry').notNull(),
  activeModules: text('active_modules').array().notNull().default([]),
  plan: text('plan').notNull().default('starter'),
  status: text('status').notNull().default('active'),
  region: text('region').notNull().default('eu-central-1'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Organization = typeof organization.$inferSelect;
export type NewOrganization = typeof organization.$inferInsert;
