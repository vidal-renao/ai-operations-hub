export {};

/**
 * rls-check — verifies every @tenant table has RLS enabled + a policy,
 * then runs a cross-tenant red-team read that must return 0 rows.
 *
 * TODO(OQ-001 / Fase C / T-0104): Remove the skip block below and implement
 * the real check once DATABASE_URL is wired. Convert to process.exit(1) on
 * any failure. See specs/OPEN-QUESTIONS.md OQ-001.
 */

const DATABASE_URL = process.env['DATABASE_URL'];

if (!DATABASE_URL) {
  console.warn('');
  console.warn('╔══════════════════════════════════════════════════════════════════╗');
  console.warn('║  ⚠  WARNING: rls-check SKIPPED — DATABASE_URL is not set        ║');
  console.warn('║                                                                  ║');
  console.warn('║  This is expected in Phase A (pre-Supabase setup).               ║');
  console.warn('║  ACTION REQUIRED in Phase C (T-0104):                            ║');
  console.warn('║    1. Set DATABASE_URL after supabase db push.                   ║');
  console.warn('║    2. Delete this skip block and implement the real check.        ║');
  console.warn('║    3. Add DATABASE_URL as a GitHub Actions secret (OQ-002).      ║');
  console.warn('║  See specs/OPEN-QUESTIONS.md OQ-001 + OQ-002.                   ║');
  console.warn('╚══════════════════════════════════════════════════════════════════╝');
  console.warn('');
  process.exit(0);
}

// Real implementation: T-0104 (M1 / Phase C)
// Will introspect information_schema, assert every @tenant table has
// ENABLE ROW LEVEL SECURITY + a tenant_isolation policy, and run a
// cross-tenant SELECT that must return 0 rows.
console.log('rls-check: DATABASE_URL present — real check pending T-0104.');
process.exit(0);
