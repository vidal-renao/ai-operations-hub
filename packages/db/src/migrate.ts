/**
 * db:migrate — T-0005
 * In Phase C, migrations are applied via Supabase MCP (001/002/003_*.sql).
 * In Phase D+, this runner applies new Drizzle-generated migrations.
 */
// DATABASE_URL loaded via tsx --env-file-if-exists (local) or env secret (CI)

const DATABASE_URL = process.env['DATABASE_URL'];

if (!DATABASE_URL) {
  console.warn('[db:migrate] DATABASE_URL not set — configure Supabase first (Phase C).');
  process.exit(0);
}

console.log('[db:migrate] Migrations managed via Supabase MCP in Phase C.');
console.log('[db:migrate] For new migrations: drizzle-kit generate → apply via supabase MCP.');
