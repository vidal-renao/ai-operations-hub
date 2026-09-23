import { z } from 'zod';
import { audit, createTicket, listTickets, withTenant } from '@hub/db';
import { apiJson, authorizeApiV1 } from '@/lib/api-v1';

export const dynamic = 'force-dynamic';

const CreateTicket = z.object({
  title: z.string().min(1).max(255),
  description: z.string().max(10_000).optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
});

export async function GET(req: Request): Promise<Response> {
  const auth = await authorizeApiV1(req, 'tickets:read');
  if (auth.error) return auth.error;
  const url = new URL(req.url);
  const status = url.searchParams.get('status') ?? undefined;
  const priority = url.searchParams.get('priority') ?? undefined;
  const allowedStatus = new Set(['open', 'in_progress', 'resolved', 'closed']);
  const allowedPriority = new Set(['low', 'medium', 'high', 'critical']);
  if (status && !allowedStatus.has(status)) return apiJson({ error: { code: 'invalid_status' } }, 400);
  if (priority && !allowedPriority.has(priority)) return apiJson({ error: { code: 'invalid_priority' } }, 400);

  const data = await withTenant(auth.context.tenantId, (db) =>
    listTickets(db, auth.context.tenantId, {
      ...(status ? { status } : {}),
      ...(priority ? { priority } : {}),
    }),
  );
  return apiJson({ data }, 200, auth.context.remaining);
}

export async function POST(req: Request): Promise<Response> {
  const auth = await authorizeApiV1(req, 'tickets:write');
  if (auth.error) return auth.error;

  let json: unknown;
  try { json = await req.json(); } catch { return apiJson({ error: { code: 'invalid_json' } }, 400); }
  const parsed = CreateTicket.safeParse(json);
  if (!parsed.success) {
    return apiJson({ error: { code: 'validation_error', details: parsed.error.flatten().fieldErrors } }, 400);
  }

  const ticket = await withTenant(auth.context.tenantId, async (db) => {
    const created = await createTicket(db, {
      tenantId: auth.context.tenantId,
      title: parsed.data.title,
      description: parsed.data.description ?? null,
      status: 'open',
      priority: parsed.data.priority,
      assigneeId: null,
      assetId: null,
      createdBy: `api-key:${auth.context.keyId}`,
    });
    await audit(db, {
      tenantId: auth.context.tenantId,
      actorId: `api-key:${auth.context.keyId}`,
      action: 'api.v1.ticket.create',
      entityType: 'itsm_ticket',
      entityId: created.id,
      payload: { title: created.title, priority: created.priority },
    });
    return created;
  });

  return apiJson({ data: ticket }, 201, auth.context.remaining);
}
