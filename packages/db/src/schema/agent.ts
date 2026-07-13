import {
  pgSchema, uuid, text, integer, doublePrecision, timestamp, jsonb,
} from 'drizzle-orm/pg-core';
import { organization } from './organization.js';

const hubSchema = pgSchema('hub');

// ── ai_agent ────────────────────────────────────────────────────────────────
// A tenant-defined AI agent (FR-AI-02). @tenant, RLS-protected.
// `permissions` is the agent's action ceiling — the runtime intersects it with the
// caller's permissions, so an agent can never act beyond what it was granted.

export const aiAgent = hubSchema.table('ai_agent', {
  id:                 uuid('id').primaryKey().defaultRandom(),
  tenantId:           uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  name:               text('name').notNull(),
  specialty:          text('specialty'),
  objective:          text('objective'),
  model:              text('model').notNull().default('claude-haiku-4-5-20251001'),
  systemPrompt:       text('system_prompt'),
  tools:              jsonb('tools').notNull().default([]),
  // References hub.knowledge_source (created in M6b); no FK until then — empty in M6a.
  knowledgeSourceIds: uuid('knowledge_source_ids').array().notNull().default([]),
  permissions:        text('permissions').array().notNull().default([]),
  channels:           jsonb('channels').notNull().default([]),
  status:             text('status').notNull().default('draft'), // draft | active | archived
  createdAt:          timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:          timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ── ai_agent_run ─────────────────────────────────────────────────────────────
// One row per agent execution (test panel or channel). @tenant, RLS-protected.
// Powers per-agent analytics (runs / success rate / spend) alongside ai_cost_ledger.

export const aiAgentRun = hubSchema.table('ai_agent_run', {
  id:               uuid('id').primaryKey().defaultRandom(),
  tenantId:         uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  agentId:          uuid('agent_id').notNull().references(() => aiAgent.id, { onDelete: 'cascade' }),
  input:            text('input').notNull(),
  output:           text('output'),
  status:           text('status').notNull().default('succeeded'), // succeeded | failed
  steps:            jsonb('steps').notNull().default([]),
  promptTokens:     integer('prompt_tokens').notNull().default(0),
  completionTokens: integer('completion_tokens').notNull().default(0),
  costUsd:          doublePrecision('cost_usd').notNull().default(0),
  traceId:          text('trace_id'),
  createdAt:        timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type AiAgent    = typeof aiAgent.$inferSelect;
export type NewAiAgent = typeof aiAgent.$inferInsert;
export type AiAgentRun    = typeof aiAgentRun.$inferSelect;
export type NewAiAgentRun = typeof aiAgentRun.$inferInsert;
