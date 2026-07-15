import { eq, and, gte, sum } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import type { HubDb } from '../client.js';
import { aiCostLedger, embedding } from '../schema/ai.js';
import type { NewAiCostLedger, NewEmbedding, Embedding } from '../schema/ai.js';

// ── cost ledger ───────────────────────────────────────────────────────────────

export async function writeCostEntry(
  db: HubDb,
  entry: Omit<NewAiCostLedger, 'id' | 'createdAt'>,
): Promise<void> {
  await db.insert(aiCostLedger).values(entry);
}

/** Returns total tokens used by a tenant in the last 24 hours (rate-limit check). */
export async function getDailyTokenUsage(
  db: HubDb,
  tenantId: string,
): Promise<number> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ total: sum(aiCostLedger.totalTokens) })
    .from(aiCostLedger)
    .where(
      and(
        eq(aiCostLedger.tenantId, tenantId),
        gte(aiCostLedger.createdAt, since),
      ),
    );
  return Number(rows[0]?.total ?? 0);
}

// ── embedding + retrieval ─────────────────────────────────────────────────────

export async function upsertEmbedding(
  db: HubDb,
  entry: Omit<NewEmbedding, 'id' | 'createdAt'>,
): Promise<void> {
  // Build update set without undefined (exactOptionalPropertyTypes)
  const updateSet: { content: string; embedding?: number[] | null } = { content: entry.content };
  if (entry.embedding !== undefined) updateSet['embedding'] = entry.embedding;

  await db
    .insert(embedding)
    .values(entry)
    .onConflictDoUpdate({
      // chunkIndex defaults to 0 — single-chunk sources (tickets) keep their old key shape.
      target: [embedding.tenantId, embedding.sourceType, embedding.sourceId, embedding.chunkIndex],
      set:    updateSet,
    });
}

/**
 * Removes chunks past the new chunk count when a source is re-indexed shorter
 * (otherwise stale tail chunks would keep matching retrieval).
 */
export async function deleteEmbeddingsBeyond(
  db: HubDb,
  tenantId: string,
  sourceType: string,
  sourceId: string,
  keepCount: number,
): Promise<void> {
  await db.execute(sql`
    DELETE FROM hub.embedding
    WHERE  tenant_id = ${tenantId}::uuid
    AND    source_type = ${sourceType}
    AND    source_id = ${sourceId}
    AND    chunk_index >= ${keepCount}
  `);
}

/**
 * Retrieves the top-K most similar embeddings for a tenant using pgvector cosine search.
 * Always filtered by tenant_id (RLS + explicit filter — defense in depth).
 *
 * `excludeSourceTypes` gates whole content classes out of retrieval — e.g. agents
 * without the `read_documents` tool never see 'document' chunks (M6b, deny by default).
 */
export async function retrieveContext(
  db: HubDb,
  tenantId: string,
  queryVector: number[],
  topK = 5,
  excludeSourceTypes: readonly string[] = [],
): Promise<Embedding[]> {
  const vectorLiteral = `[${queryVector.join(',')}]`;
  // Each excluded type is an individual bound parameter — postgres.js in transaction
  // mode (prepare:false) rejects drizzle's array-typed params, so no `::text[]` here.
  const exclusion = excludeSourceTypes.length > 0
    ? sql`AND source_type NOT IN (${sql.join(excludeSourceTypes.map((t) => sql`${t}`), sql`, `)})`
    : sql``;
  // Use raw SQL for the <=> operator (cosine distance) — Drizzle has no built-in vector ops.
  const rows = await db.execute<Embedding>(sql`
    SELECT id, tenant_id, source_type, source_id, chunk_index, content, embedding::text, created_at
    FROM   hub.embedding
    WHERE  tenant_id = ${tenantId}::uuid
    ${exclusion}
    ORDER  BY embedding <=> ${vectorLiteral}::extensions.vector
    LIMIT  ${topK}
  `);
  return rows as unknown as Embedding[];
}
