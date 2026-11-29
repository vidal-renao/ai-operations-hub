import { pgSchema, uuid, text, integer, timestamp, jsonb, unique } from 'drizzle-orm/pg-core';
import { organization } from './organization.js';

const hubSchema = pgSchema('hub');

// ── knowledge_source ──────────────────────────────────────────────────────────
// A configured origin of documents (pdf upload, web, sharepoint, …). RLS-protected.
// Only 'pdf' (manual upload) is concrete in M6b; other types are declared, stubbed (M7 T-0705).

export const knowledgeSource = hubSchema.table('knowledge_source', {
  id:         uuid('id').primaryKey().defaultRandom(),
  tenantId:   uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  type:       text('type').notNull(),
  config:     jsonb('config').notNull().default({}),
  syncStatus: text('sync_status').notNull().default('idle'),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ── document ──────────────────────────────────────────────────────────────────
// One ingested file (ADR-004): metadata + pipeline status. Bytes live in Supabase
// Storage (`hub-documents`, key = tenantId/documentId/filename); text lives in
// hub.embedding chunks; `extracted` holds summary/entities/counts only.

export const document = hubSchema.table('document', {
  id:         uuid('id').primaryKey().defaultRandom(),
  tenantId:   uuid('tenant_id').notNull().references(() => organization.id, { onDelete: 'cascade' }),
  sourceId:   uuid('source_id').references(() => knowledgeSource.id, { onDelete: 'set null' }),
  filename:   text('filename').notNull(),
  mime:       text('mime').notNull(),
  sizeBytes:  integer('size_bytes').notNull().default(0),
  storageKey: text('storage_key').notNull(),
  docType:    text('doc_type'),
  extracted:  jsonb('extracted'),
  status:     text('status').notNull().default('uploaded'),
  error:      text('error'),
  createdBy:  text('created_by').notNull().default('unknown'),
  createdAt:  timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt:  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  tenantIdentity: unique('document_id_tenant_unique').on(table.id, table.tenantId),
}));

export type KnowledgeSource    = typeof knowledgeSource.$inferSelect;
export type NewKnowledgeSource = typeof knowledgeSource.$inferInsert;
export type Document           = typeof document.$inferSelect;
export type NewDocument        = typeof document.$inferInsert;
