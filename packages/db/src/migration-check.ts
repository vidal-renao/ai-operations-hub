/**
 * Verifies that repository Supabase migration filenames match the migration history applied to the
 * connected database. Prevents timestamp/name drift between MCP-applied migrations and committed SQL.
 */
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { setDefaultResultOrder } from 'node:dns';
import postgres from 'postgres';

setDefaultResultOrder('ipv4first');

const DATABASE_URL = process.env['DATABASE_URL'];
if (!DATABASE_URL) {
  console.error('[migration-check] DATABASE_URL is required');
  process.exit(1);
}

const migrationDir = fileURLToPath(new URL('../../../supabase/migrations/', import.meta.url));
const files = (await readdir(migrationDir))
  .filter((name) => /^\d+_hub_\d+_.*\.sql$/.test(name))
  .sort();

const repoMigrations = files.map((file) => {
  const match = file.match(/^(\d+)_(.+)\.sql$/);
  if (!match) throw new Error('Invalid migration filename: ' + file);
  return { version: match[1]!, name: match[2]!, file };
});

const sql = postgres(DATABASE_URL, {
  max: 1,
  prepare: false,
  onnotice: () => {},
  ssl: { rejectUnauthorized: false },
});

try {
  const applied = await sql<{ version: string; name: string }[]>`
    SELECT version::text, name
    FROM supabase_migrations.schema_migrations
    WHERE name ~ '^hub_[0-9]+_'
    ORDER BY version
  `;

  const repoKeys = new Set(repoMigrations.map((m) => m.version + ':' + m.name));
  const dbKeys = new Set(applied.map((m) => m.version + ':' + m.name));

  const repoMissingInDb = repoMigrations.filter((m) => !dbKeys.has(m.version + ':' + m.name));
  const dbMissingInRepo = applied.filter((m) => !repoKeys.has(m.version + ':' + m.name));

  if (repoMissingInDb.length || dbMissingInRepo.length) {
    console.error('[migration-check] migration history drift detected');
    for (const item of repoMissingInDb) console.error('  repo-only: ' + item.file);
    for (const item of dbMissingInRepo) console.error('  db-only: ' + item.version + '_' + item.name + '.sql');
    process.exitCode = 1;
  } else {
    console.log('[migration-check] ✓ ' + repoMigrations.length + ' versioned hub migrations match Supabase history');
  }
} finally {
  await sql.end();
}
