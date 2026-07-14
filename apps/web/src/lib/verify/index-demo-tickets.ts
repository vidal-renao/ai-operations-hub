/**
 * ⚠️ VERIFICATION INFRASTRUCTURE — NOT the production ingestion pipeline.
 *
 * Indexes the existing ITSM tickets of the DEMO tenants into `hub.embedding` so that
 * RAG grounding (Agent Builder, D.2 of the Voyage mission) can be verified end-to-end
 * with real content. Approved by the CTO 2026-07-13 with this exact scope:
 *   - demo tenants only (hard allowlist below),
 *   - existing tickets only, via `upsertEmbedding` (idempotent re-runs),
 *   - cost tracked as `embed:reindex`, audited as `vectorstore.reindex` (counts, no content).
 *
 * The REAL ingestion pipeline (chunking, metadata, citable sources, knowledge_source) is
 * M6b Document Intelligence — designed there, not here.
 */
import {
  getOrganizationBySlug, withTenant, listTickets,
  upsertEmbedding, writeCostEntry, audit,
} from '@hub/db';
import { embedMany } from '@hub/ai';

// Hard allowlist — this must never touch a non-demo tenant.
const DEMO_TENANT_SLUGS = ['grand-vista-hotel', 'novatech-msp', 'lex-partners-legal'] as const;

export interface IndexDemoTenantResult {
  slug:      string;
  indexed:   number;
  tokens:    number;
  costUsd:   number;
  skipped?:  'tenant-not-found' | 'no-tickets';
}

export interface IndexDemoResult {
  tenants: IndexDemoTenantResult[];
  total:   number;
}

/** Throws if VOYAGE_API_KEY is unset — indexing zero vectors would poison retrieval. */
export async function indexDemoTickets(): Promise<IndexDemoResult> {
  if (!process.env['VOYAGE_API_KEY']?.trim()) {
    throw new Error('VOYAGE_API_KEY is not set — refusing to index zero vectors.');
  }
  if (!process.env['DATABASE_URL']) {
    throw new Error('DATABASE_URL is not set.');
  }

  const tenants: IndexDemoTenantResult[] = [];

  for (const slug of DEMO_TENANT_SLUGS) {
    const org = await getOrganizationBySlug(slug);
    if (!org) {
      tenants.push({ slug, indexed: 0, tokens: 0, costUsd: 0, skipped: 'tenant-not-found' });
      continue;
    }

    const tickets = await withTenant(org.id, (db) => listTickets(db, org.id, {}));
    if (tickets.length === 0) {
      tenants.push({ slug, indexed: 0, tokens: 0, costUsd: 0, skipped: 'no-tickets' });
      continue;
    }

    // One batched Voyage call per tenant (input_type=document).
    const texts = tickets.map(
      (t) => `${t.ticketNumber} [${t.status}/${t.priority}] ${t.title}` +
             (t.description ? `\n${t.description}` : ''),
    );
    const { vectors, usage } = await embedMany({
      tenantId: org.id, agentId: 'verify-index', costTag: 'embed:reindex',
      inputs: texts, inputType: 'document',
    });

    // Upserts + cost + audit in ONE tenant tx (RLS enforced via SET LOCAL app.tenant_id).
    await withTenant(org.id, async (db) => {
      for (let i = 0; i < tickets.length; i++) {
        await upsertEmbedding(db, {
          tenantId: org.id,
          sourceType: 'itsm_ticket',
          sourceId: tickets[i]!.id,
          content: texts[i]!,
          embedding: vectors[i]!,
        });
      }
      await writeCostEntry(db, {
        tenantId: org.id, agentId: 'verify-index', model: usage.model,
        promptTokens: usage.promptTokens, completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens, estimatedCostUsd: usage.estimatedCostUsd,
        costTag: 'embed:reindex',
      });
      await audit(db, {
        tenantId: org.id, actorId: 'verify-script',
        action: 'vectorstore.reindex', entityType: 'embedding', entityId: org.id,
        payload: { sourceType: 'itsm_ticket', count: tickets.length, model: usage.model },
      });
    });

    tenants.push({
      slug, indexed: tickets.length,
      tokens: usage.totalTokens, costUsd: usage.estimatedCostUsd,
    });
  }

  return { tenants, total: tenants.reduce((n, t) => n + t.indexed, 0) };
}
