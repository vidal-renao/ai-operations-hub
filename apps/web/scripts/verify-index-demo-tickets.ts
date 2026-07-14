/**
 * ⚠️ VERIFICATION INFRASTRUCTURE — NOT the production ingestion pipeline.
 *
 * Thin CLI wrapper around `indexDemoTickets()` (src/lib/verify/index-demo-tickets.ts) —
 * see that file for the CTO-approved scope. Run manually:
 *   pnpm --filter @hub/web verify:index-demo
 */
import { indexDemoTickets } from '../src/lib/verify/index-demo-tickets.js';

async function main(): Promise<void> {
  const result = await indexDemoTickets();
  for (const t of result.tenants) {
    if (t.skipped) {
      console.log(`[verify-index] ${t.slug}: skipped (${t.skipped})`);
    } else {
      console.log(
        `[verify-index] ${t.slug}: indexed ${t.indexed} tickets ` +
        `(${t.tokens} tokens, ~$${t.costUsd.toFixed(6)})`,
      );
    }
  }
  console.log(`[verify-index] done — ${result.total} embeddings upserted across demo tenants.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('[verify-index] failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
