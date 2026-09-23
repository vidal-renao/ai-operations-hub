/**
 * Package-local migration entrypoint.
 *
 * Supabase migration history is authoritative for this project. Running schema changes through a
 * second migration engine risks version drift, so application migrations must be applied from the
 * repository root with:
 *
 *   pnpm db:migrate
 *
 * which delegates to `supabase db push` and then re-applies/verifies the RLS contract.
 */
console.error('[db:migrate] Do not run @hub/db migrate directly.');
console.error('[db:migrate] From the repository root run: pnpm db:migrate');
process.exit(1);
