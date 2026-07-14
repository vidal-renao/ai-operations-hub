import {
  pgSchema, uuid, text, integer, doublePrecision, timestamp, customType,
} from 'drizzle-orm/pg-core';
import { organization } from './organization.js';

const hubSchema = pgSchema('hub');

// Custom column type for pgvector.
// 1024 dims = Voyage voyage-4-lite default (ADR-005, migration 010; was 1536 pre-Voyage, never populated).
const vector1024 = customType<{ data: number[]; driverData: string }>({
  dataType() { return 'extensions.vector(1024)'; },
  toDriver(value: number[]) { return `[${value.join(',')}]`; },
  fromDriver(value: string) { return JSON.parse(value) as number[]; },
});

// ── ai_cost_ledger ─────────────────────────────────────────────────────────────
// One row per AI call: tenant, model, tokens, cost, tag. RLS-protected.

export const aiCostLedger = hubSchema.table('ai_cost_ledger', {
  id:               uuid('id').primaryKey().defaultRandom(),
  tenantId:         uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  agentId:          text('agent_id').notNull().default('copilot'),
  model:            text('model').notNull(),
  promptTokens:     integer('prompt_tokens').notNull().default(0),
  completionTokens: integer('completion_tokens').notNull().default(0),
  totalTokens:      integer('total_tokens').notNull().default(0),
  estimatedCostUsd: doublePrecision('estimated_cost_usd').notNull().default(0),
  costTag:          text('cost_tag').notNull(),
  createdAt:        timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ── embedding ─────────────────────────────────────────────────────────────────
// Tenant-scoped vector embeddings for RAG retrieval. RLS-protected.

export const embedding = hubSchema.table('embedding', {
  id:         uuid('id').primaryKey().defaultRandom(),
  tenantId:   uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  sourceType: text('source_type').notNull(),
  sourceId:   text('source_id').notNull(),
  // Multi-chunk sources (documents, migration 011) — unique per (tenant, source_type, source_id, chunk_index).
  chunkIndex: integer('chunk_index').notNull().default(0),
  content:    text('content').notNull(),
  embedding:  vector1024('embedding'),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type AiCostLedger    = typeof aiCostLedger.$inferSelect;
export type NewAiCostLedger = typeof aiCostLedger.$inferInsert;
export type Embedding       = typeof embedding.$inferSelect;
export type NewEmbedding    = typeof embedding.$inferInsert;
