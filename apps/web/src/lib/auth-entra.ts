/**
 * Microsoft Entra ID issuer validation for the multi-tenant (`common`) endpoint (T-1053, R2).
 *
 * With `common`, the `iss` claim carries the *customer's* Entra tenant id, so it cannot be
 * compared with a fixed string. It must equal `https://login.microsoftonline.com/{tid}/v2.0`
 * for the `tid` claim of the same token. Whether that Entra tenant may sign in at all is a
 * separate check against `hub.membership` (never done here).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISSUER_PREFIX = 'https://login.microsoftonline.com/';
const ISSUER_SUFFIX = '/v2.0';

export type EntraIssuerResult =
  | { readonly ok: true; readonly entraTenantId: string }
  | { readonly ok: false; readonly reason: 'missing_claims' | 'invalid_tid' | 'issuer_tid_mismatch' };

export function validateEntraIssuer(claims: Readonly<Record<string, unknown>>): EntraIssuerResult {
  const { iss, tid } = claims;
  if (typeof iss !== 'string' || typeof tid !== 'string') return { ok: false, reason: 'missing_claims' };
  if (!UUID.test(tid)) return { ok: false, reason: 'invalid_tid' };
  const expected = `${ISSUER_PREFIX}${tid.toLowerCase()}${ISSUER_SUFFIX}`;
  if (iss.toLowerCase() !== expected) return { ok: false, reason: 'issuer_tid_mismatch' };
  return { ok: true, entraTenantId: tid.toLowerCase() };
}
