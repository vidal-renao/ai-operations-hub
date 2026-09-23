import { and, desc, eq } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { document, knowledgeSource } from '../schema/document.js';
import type { Document, NewDocument, KnowledgeSource } from '../schema/document.js';

// All calls run inside withTenant() (RLS) — tenant filters are defense in depth.

export async function listDocuments(
  db: HubDb,
  tenantId: string,
  limit = 50,
): Promise<Document[]> {
  return db
    .select()
    .from(document)
    .where(eq(document.tenantId, tenantId))
    .orderBy(desc(document.createdAt))
    .limit(limit);
}

export async function getDocument(
  db: HubDb,
  id: string,
): Promise<Document | undefined> {
  const rows = await db.select().from(document).where(eq(document.id, id)).limit(1);
  return rows[0];
}

export async function createDocument(
  db: HubDb,
  entry: Omit<NewDocument, 'createdAt' | 'updatedAt'>,
): Promise<Document> {
  const rows = await db.insert(document).values(entry).returning();
  return rows[0]!;
}

export interface DocumentPipelineUpdate {
  status:     'uploaded' | 'extracting' | 'indexed' | 'failed';
  docType?:   string | null;
  extracted?: unknown;
  error?:     string | null;
}

export async function updateDocumentPipeline(
  db: HubDb,
  tenantId: string,
  id: string,
  update: DocumentPipelineUpdate,
): Promise<Document | undefined> {
  const set: Record<string, unknown> = { status: update.status, updatedAt: new Date() };
  if (update.docType !== undefined)   set['docType']   = update.docType;
  if (update.extracted !== undefined) set['extracted'] = update.extracted;
  if (update.error !== undefined)     set['error']     = update.error;

  const rows = await db
    .update(document)
    .set(set)
    .where(and(eq(document.id, id), eq(document.tenantId, tenantId)))
    .returning();
  return rows[0];
}

export async function listKnowledgeSources(db: HubDb, tenantId: string): Promise<KnowledgeSource[]> {
  return db.select().from(knowledgeSource).where(eq(knowledgeSource.tenantId, tenantId));
}
