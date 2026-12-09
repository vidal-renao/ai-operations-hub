import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const directory = new URL('../migrations/', import.meta.url);
const structure = [
  '013_supabase_single_company.sql',
  '014_crm_core.sql',
  '015_crm_opportunities_tasks.sql',
  '016_crm_document_links.sql',
  '017_it_msp_crm.sql',
  '018_real_estate_crm.sql',
  '019_hotel_crm.sql',
  '020_msp_service.sql',
  '021_crm_document_work_links.sql',
  '023_crm_runtime_access.sql',
];
const conversion = '022_demo_legal_to_real_estate.sql';

function readMigration(name) {
  const sql = readFileSync(new URL(name, directory), 'utf8').replaceAll('\r\n', '\n');
  if (sql.match(/^BEGIN;$/gm)?.length !== 1 || sql.match(/^COMMIT;$/gm)?.length !== 1 ||
      !/\nCOMMIT;\s*$/.test(sql)) {
    throw new Error('Unexpected transaction wrapper in ' + name);
  }
  const checksum = createHash('sha256').update(sql).digest('hex');
  const body = sql.replace(/^BEGIN;$/m, '').replace(/\nCOMMIT;\s*$/, '').trim();
  return { name, checksum, body };
}

const [phase, end = 'commit', ...extra] = process.argv.slice(2);
if (!['structure', 'demo'].includes(phase) || !['commit', 'rollback'].includes(end) || extra.length) {
  throw new Error('Usage: node packages/db/scripts/render-crm-cutover.mjs structure|demo [commit|rollback]');
}

const required = structure.map(readMigration);
const target = phase === 'structure' ? required : [readMigration(conversion)];
const expected = phase === 'structure'
  ? `IF EXISTS (SELECT FROM hub.crm_delivery_migration) THEN
    RAISE EXCEPTION 'CRM delivery ledger already contains entries; inspect before proceeding';
  END IF;`
  : `IF (SELECT count(*) FROM hub.crm_delivery_migration WHERE (filename, sha256) IN (
    ${required.map(({ name, checksum }) => "('" + name + "','" + checksum + "')").join(',\n    ')}
  )) <> ${required.length} OR (SELECT count(*) FROM hub.crm_delivery_migration) <> ${required.length} THEN
    RAISE EXCEPTION 'Demo conversion requires the exact structural migration ledger';
  END IF;`;

const ledger = phase === 'structure' ? `
CREATE TABLE IF NOT EXISTS hub.crm_delivery_migration (
  filename text PRIMARY KEY,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE hub.crm_delivery_migration ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub.crm_delivery_migration FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hub.crm_delivery_migration FROM PUBLIC, anon, authenticated, hub_crm_runtime;
` : '';

process.stdout.write(`BEGIN;
SET LOCAL lock_timeout = '5s';
SELECT pg_advisory_xact_lock(hashtextextended('hub.crm_delivery_migration', 0));
DO $check$
BEGIN
  IF current_setting('server_version_num')::int / 10000 <> 17
    OR to_regclass('hub.organization') IS NULL
    OR to_regclass('hub.itsm_ticket') IS NULL THEN
    RAISE EXCEPTION 'Expected PostgreSQL 17 with the reviewed hub baseline';
  END IF;
END
$check$;
${ledger}
DO $phase$
BEGIN
  ${expected}
END
$phase$;

${target.map(({ name, checksum, body }) => `-- ${name}
${body}
INSERT INTO hub.crm_delivery_migration (filename, sha256)
VALUES ('${name}', '${checksum}');`).join('\n\n')}
${end.toUpperCase()};
`);
