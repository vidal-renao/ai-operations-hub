import { runAuthPreflight } from '../src/lib/auth-preflight';

const result = runAuthPreflight(process.env);
const icon = { ok: 'OK   ', warn: 'WARN ', error: 'ERROR' } as const;
for (const c of result.checks) console.log(`${icon[c.level]} ${c.name}: ${c.message}`);
console.log(
  result.redirectUri
    ? `\nRedirect URI to register in the Entra app (Web platform):\n  ${result.redirectUri}`
    : '\nRedirect URI: unknown (set AUTH_URL to compute it).',
);
console.log(result.ok ? '\nPre-flight passed (offline checks only; no Entra round trip was made).' : '\nPre-flight FAILED.');
process.exit(result.ok ? 0 : 1);
