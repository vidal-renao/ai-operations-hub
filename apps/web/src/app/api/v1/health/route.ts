import { apiJson, authorizeApiV1 } from '@/lib/api-v1';

export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<Response> {
  const auth = await authorizeApiV1(req, 'tickets:read');
  if (auth.error) return auth.error;
  return apiJson({ data: { status: 'ok', version: 'v1' } }, 200, auth.context.remaining);
}
