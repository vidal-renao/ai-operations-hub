import { pgSchema, text, uuid, timestamp, jsonb } from 'drizzle-orm/pg-core';
import { organization } from './organization.js';

const hubSchema = pgSchema('hub');

export const workflow = hubSchema.table('workflow', {
  id:          uuid('id').primaryKey().defaultRandom(),
  tenantId:    uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  name:        text('name').notNull(),
  description: text('description'),
  status:      text('status').notNull().default('draft'),
  graph:       jsonb('graph').notNull(),
  createdAt:   timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const workflowRun = hubSchema.table('workflow_run', {
  id:             uuid('id').primaryKey().defaultRandom(),
  tenantId:       uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  workflowId:     uuid('workflow_id').notNull().references(() => workflow.id, { onDelete: 'cascade' }),
  status:         text('status').notNull().default('queued'),
  triggerPayload: jsonb('trigger_payload'),
  steps:          jsonb('steps').notNull().default([]),
  error:          text('error'),
  startedAt:      timestamp('started_at', { withTimezone: true }),
  finishedAt:     timestamp('finished_at', { withTimezone: true }),
  createdAt:      timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Workflow    = typeof workflow.$inferSelect;
export type NewWorkflow = typeof workflow.$inferInsert;
export type WorkflowRun    = typeof workflowRun.$inferSelect;
export type NewWorkflowRun = typeof workflowRun.$inferInsert;
