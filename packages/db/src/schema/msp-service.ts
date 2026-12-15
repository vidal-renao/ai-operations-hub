import { foreignKey, index, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { hubSchema, organization } from './organization.js';
import { itsmAsset } from './itsm.js';

/** Scheduled work is a dated record. Nothing here executes automatically. */
export const mspMaintenance = hubSchema.table('msp_maintenance', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  assetId: uuid('asset_id').notNull(),
  title: text('title').notNull(),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  asset: foreignKey({
    name: 'msp_maintenance_asset_tenant_fk',
    columns: [table.assetId, table.tenantId],
    foreignColumns: [itsmAsset.id, itsmAsset.tenantId],
  }).onDelete('restrict'),
  tenantSchedule: index('msp_maintenance_tenant_schedule_idx').on(table.tenantId, table.scheduledAt, table.id),
  tenantAsset: index('msp_maintenance_tenant_asset_idx').on(table.tenantId, table.assetId),
}));

export type MspMaintenance = typeof mspMaintenance.$inferSelect;
