import { apiJson, authorizeApiV1 } from '@/lib/api-v1';
import { searchTenantContent, withTenant } from '@hub/db';

export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<Response> {
  const auth = await authorizeApiV1(req, 'search:read');
  if (auth.error) return auth.error;
  const q = new URL(req.url).searchParams.get('q')?.trim() ?? '';
  if (q.length < 2 || q.length > 200) return apiJson({ error: { code: 'invalid_query' } }, 400);

  const data = await withTenant(auth.context.tenantId, (db) =>
    searchTenantContent(db, auth.context.tenantId, q, { tickets: true, documents: true, limit: 20 }),
  );
  return apiJson({ data }, 200, auth.context.remaining);
}
