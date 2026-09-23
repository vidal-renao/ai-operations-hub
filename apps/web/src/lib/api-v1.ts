import { NextResponse } from 'next/server';
import { consumeApiRateLimit, withTenant } from '@hub/db';
import { authenticateApiRequest, type ApiScope } from './api-auth';

export interface ApiV1Context {
  tenantId: string;
  keyId: string;
  remaining: number;
}

export async function authorizeApiV1(
  req: Request,
  scope: ApiScope | null,
): Promise<{ context: ApiV1Context; error: null } | { context: null; error: Response }> {
  const auth = await authenticateApiRequest(req, scope);
  if (!auth) {
    return {
      context: null,
      error: NextResponse.json({ error: { code: 'unauthorized', message: 'Invalid API key or scope' } }, { status: 401 }),
    };
  }

  const rate = await withTenant(auth.tenantId, (db) =>
    consumeApiRateLimit(db, auth.tenantId, auth.keyId, 60),
  );
  if (!rate.allowed) {
    return {
      context: null,
      error: NextResponse.json(
        { error: { code: 'rate_limited', message: 'API rate limit exceeded' } },
        { status: 429, headers: { 'Retry-After': '60', 'X-RateLimit-Remaining': '0' } },
      ),
    };
  }
  return { context: { tenantId: auth.tenantId, keyId: auth.keyId, remaining: rate.remaining }, error: null };
}

export function apiJson(data: unknown, status = 200, remaining?: number): Response {
  const headers: Record<string, string> = {};
  if (remaining !== undefined) headers['X-RateLimit-Remaining'] = String(remaining);
  return NextResponse.json(data, { status, headers });
}
