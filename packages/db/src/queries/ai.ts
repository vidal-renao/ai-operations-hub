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
      target: [embedding.tenantId, embedding.sourceType, embedding.sourceId],
      set:    updateSet,
    });
}

/**
 * Retrieves the top-K most similar embeddings for a tenant using pgvector cosine search.
 * Always filtered by tenant_id (RLS + explicit filter — defense in depth).
 */
export async function retrieveContext(
  db: HubDb,
  tenantId: string,
  queryVector: number[],
  topK = 5,
): Promise<Embedding[]> {
  const vectorLiteral = `[${queryVector.join(',')}]`;
  // Use raw SQL for the <=> operator (cosine distance) — Drizzle has no built-in vector ops.
  const rows = await db.execute<Embedding>(sql`
    SELECT id, tenant_id, source_type, source_id, content, embedding::text, created_at
    FROM   hub.embedding
    WHERE  tenant_id = ${tenantId}::uuid
    ORDER  BY embedding <=> ${vectorLiteral}::extensions.vector
    LIMIT  ${topK}
  `);
  return rows as unknown as Embedding[];
}
