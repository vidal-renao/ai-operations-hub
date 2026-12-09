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

const [phase, ...options] = process.argv.slice(2);
const [end = 'commit'] = options;
if (!['preflight', 'structure', 'demo'].includes(phase) ||
    !['commit', 'rollback'].includes(end) || options.length > (phase === 'preflight' ? 0 : 1)) {
  throw new Error('Usage: node packages/db/scripts/render-crm-cutover.mjs preflight | structure|demo [commit|rollback]');
}

const required = structure.map(readMigration);
const structuralTables = required.flatMap(({ body }) =>
  Array.from(body.matchAll(/^\s*CREATE\s+TABLE\s+hub\.([a-z][a-z0-9_]*)\s*\(/gim), ([, name]) => "'" + name + "'"),
);
const baselineCheck = `DO $check$
BEGIN
  IF current_setting('server_version_num')::int / 10000 <> 17
    OR to_regclass('hub.organization') IS NULL
    OR to_regclass('hub.itsm_ticket') IS NULL THEN
    RAISE EXCEPTION 'Expected PostgreSQL 17 with the reviewed hub baseline';
  END IF;
END
$check$;`;
const structureCheck = `DO $structure_check$
DECLARE
  existing_tables text;
BEGIN
  IF to_regclass('hub.crm_delivery_migration') IS NOT NULL THEN
    RAISE EXCEPTION 'CRM delivery ledger already exists; inspect before proceeding';
  END IF;
  SELECT string_agg(name, ', ' ORDER BY name) INTO existing_tables
  FROM unnest(ARRAY[${structuralTables.join(', ')}]) AS target(name)
  WHERE to_regclass(format('hub.%I', name)) IS NOT NULL;
  IF existing_tables IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected CRM structural relations: %', existing_tables;
  END IF;
  IF NOT EXISTS (
    SELECT FROM pg_catalog.pg_roles
    WHERE rolname = 'hub_crm_runtime' AND rolcanlogin
      AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
  ) THEN
    RAISE EXCEPTION 'Expected dedicated non-privileged hub_crm_runtime login';
  END IF;
  IF has_schema_privilege('hub_crm_runtime', 'hub', 'CREATE') OR EXISTS (
    SELECT FROM pg_catalog.pg_auth_members
    WHERE member = 'hub_crm_runtime'::regrole
  ) THEN
    RAISE EXCEPTION 'Unexpected CREATE or inherited role privileges for hub_crm_runtime';
  END IF;
END
$structure_check$;`;
if (phase === 'preflight') {
  process.stdout.write(`BEGIN READ ONLY;\n${baselineCheck}\n${structureCheck}\nCOMMIT;\n`);
  process.exit(0);
}

const target = phase === 'structure' ? required : [readMigration(conversion)];
const demoCheck = `DO $phase$
BEGIN
  IF (SELECT count(*) FROM hub.crm_delivery_migration WHERE (filename, sha256) IN (
    ${required.map(({ name, checksum }) => "('" + name + "','" + checksum + "')").join(',\n    ')}
  )) <> ${required.length} OR (SELECT count(*) FROM hub.crm_delivery_migration) <> ${required.length} THEN
    RAISE EXCEPTION 'Demo conversion requires the exact structural migration ledger';
  END IF;
END
$phase$;`;

const ledger = phase === 'structure' ? `
CREATE TABLE hub.crm_delivery_migration (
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
${baselineCheck}
${phase === 'structure' ? structureCheck : demoCheck}
${ledger}

${target.map(({ name, checksum, body }) => `-- ${name}
${body}
INSERT INTO hub.crm_delivery_migration (filename, sha256)
VALUES ('${name}', '${checksum}');`).join('\n\n')}
${end.toUpperCase()};
`);
