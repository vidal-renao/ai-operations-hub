import { createHash } from 'node:crypto';
import { findActiveApiKeyByHash, touchApiKey } from '@hub/db';

export const API_SCOPES = ['tickets:read', 'tickets:write', 'search:read'] as const;
export type ApiScope = typeof API_SCOPES[number];

export function hashApiKey(secret: string): string {
  return createHash('sha256').update(secret, 'utf8').digest('hex');
}

export function hasApiScope(scopes: readonly string[], required: ApiScope): boolean {
  return scopes.includes(required) || scopes.includes('*');
}

export async function authenticateApiRequest(
  req: Request,
  required: ApiScope | null,
): Promise<{ tenantId: string; keyId: string; scopes: string[] } | null> {
  const authorization = req.headers.get('authorization') ?? '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  const secret = match?.[1]?.trim();
  if (!secret || !secret.startsWith('aoh_live_') || secret.length > 256) return null;

  const row = await findActiveApiKeyByHash(hashApiKey(secret));
  if (!row || (required !== null && !hasApiScope(row.scopes, required))) return null;

  await touchApiKey(row.id);
  return { tenantId: row.tenantId, keyId: row.id, scopes: row.scopes };
}
