/**
 * db:provision-users — bootstrap the first real users (T-1053, until T-0701 invitations).
 *
 *   pnpm --filter @hub/db provision-users <file.json>                       # dry run (default, no writes)
 *   pnpm --filter @hub/db provision-users <file.json> --apply --confirm-host <db host>
 *
 * File: { "users": [ { "email": "...", "name": "...", "tenantSlug": "...", "role": "Owner" } ] }
 * Never creates tenants/roles, never changes an existing membership, writes an audit entry per
 * membership. Run against the shared/production database only with CTO approval.
 */
import { getSql } from './client.js';
import { applyProvisionPlan, loadProvisionState } from './provisioning/apply.js';
import { parseProvisionFile, planProvisioning } from './provisioning/plan.js';
import { readFileSync } from 'node:fs';

function dbHost(): string {
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL is required.');
  return new URL(url).hostname;
}

function argValue(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--') && a !== argValue(args, '--confirm-host'));
  if (!file) {
    console.error('Usage: provision-users <file.json> [--apply --confirm-host <db host>]');
    return 2;
  }
  const apply = args.includes('--apply');
  const host = dbHost();

  const { users } = parseProvisionFile(JSON.parse(readFileSync(file, 'utf8')));
  console.log(`Target database host: ${host}\nMode: ${apply ? 'APPLY' : 'dry run (no writes)'}\n`);

  const plan = planProvisioning(users, await loadProvisionState(users));
  for (const i of plan.items) console.log(`${i.kind.padEnd(28)} ${i.email} → ${i.tenantSlug}/${i.role}: ${i.message}`);
  if (!plan.ok) {
    console.error('\nPlan has errors or conflicts; nothing was written.');
    return 1;
  }
  if (!apply) {
    console.log('\nDry run only. Re-run with --apply --confirm-host <host> to write.');
    return 0;
  }
  if (argValue(args, '--confirm-host') !== host) {
    console.error(`\n--confirm-host must equal the target host (${host}); nothing was written.`);
    return 2;
  }
  const { created } = await applyProvisionPlan(plan);
  const after = planProvisioning(users, await loadProvisionState(users));
  const verified = after.items.every((i) => i.kind === 'noop');
  console.log(`\nApplied ${created} membership(s). Post-check (re-plan is all no-op): ${verified ? 'OK' : 'FAILED'}`);
  return verified ? 0 : 1;
}

main()
  .then(async (code) => {
    await getSql().end({ timeout: 5 });
    process.exit(code);
  })
  .catch(async (error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Unexpected error');
    await getSql().end({ timeout: 5 }).catch(() => undefined);
    process.exit(1);
  });
