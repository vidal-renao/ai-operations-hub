import { audit, getOrganizationBySlug, withTenant, listTickets, writeCostEntry, getDailyTokenUsage, isTenantAiEnabled } from '@hub/db';
import { hasPermission } from '@hub/core';
import { stream as aiStream } from '@hub/ai';
import type { AiMessage } from '@hub/ai';
import { getSession } from '@/lib/auth';
import { isSameOriginMutation } from '@/lib/request-origin';

const DAILY_TOKEN_LIMIT = 100_000;

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
  if (!isSameOriginMutation(req)) return Response.json({ error: 'invalid_origin' }, { status: 403 });
  let body: { tenantSlug?: string; message?: string; history?: AiMessage[] };
  try {
    body = await req.json() as typeof body;
  } catch {
    return new Response('Bad request', { status: 400 });
  }

  const { tenantSlug, message, history = [] } = body;
  if (!tenantSlug || !message) {
    return new Response('tenantSlug and message are required', { status: 400 });
  }

  const session = await getSession({ tenantSlug });
  if (!session) return new Response('Unauthorized', { status: 401 });
  if (!session.tenantAuthorized || !session.tenantId) return new Response('Forbidden', { status: 403 });
  if (!hasPermission(session.permissions, 'ai.copilot.use')) return new Response('Forbidden', { status: 403 });

  const org = await getOrganizationBySlug(tenantSlug);
  if (!org || org.id !== session.tenantId) return new Response('Tenant not found', { status: 404 });

  const aiEnabled = await withTenant(org.id, (db) => isTenantAiEnabled(db, org.id));
  if (!aiEnabled) {
    return Response.json({ error: 'ai_disabled' }, { status: 409 });
  }

  const dailyTokens = await withTenant(org.id, (db) => getDailyTokenUsage(db, org.id));
  if (dailyTokens >= DAILY_TOKEN_LIMIT) {
    return new Response(
      JSON.stringify({ error: 'daily_token_limit_reached' }),
      { status: 429, headers: { 'Content-Type': 'application/json' } },
    );
  }

  const recentTickets = await withTenant(org.id, (db) => listTickets(db, org.id, {}));
  const contextTickets = recentTickets.slice(0, 8);

  const systemPrompt =
    `You are a helpful AI Copilot for ${org.name}. Answer questions about the tenant's data. ` +
    `Be concise and accurate. If you reference a ticket, use its ticket number.\n\n` +
    (contextTickets.length > 0
      ? `CONTEXT — Recent tickets (tenant-scoped, grounded data):\n` +
        contextTickets
          .map(
            (t) =>
              `• ${t.ticketNumber}: [${t.status}/${t.priority}] ${t.title}` +
              (t.description ? ` — ${t.description.slice(0, 120)}` : ''),
          )
          .join('\n')
      : 'No tickets found for this tenant yet.');

  const messages: AiMessage[] = [...history, { role: 'user', content: message }];
  const encoder = new TextEncoder();
  let finalUsage: Awaited<ReturnType<typeof aiStream>> | null = null;

  const responseStream = new ReadableStream({
    async start(controller) {
      controller.enqueue(
        encoder.encode(`data: ${JSON.stringify({ type: 'grounded', sources: contextTickets.length })}\n\n`),
      );

      try {
        finalUsage = await aiStream({
          tenantId: org.id,
          agentId: 'copilot',
          costTag: 'copilot.chat',
          messages,
          system: systemPrompt,
          onChunk(text) {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ type: 'delta', content: text })}\n\n`),
            );
          },
        });

        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: 'done', usage: finalUsage })}\n\n`),
        );
      } catch {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: 'error', message: 'AI request failed' })}\n\n`),
        );
      } finally {
        controller.close();
      }

      if (finalUsage) {
        const usage = finalUsage;
        try {
          await withTenant(org.id, async (db) => {
            await writeCostEntry(db, {
              tenantId: org.id,
              agentId: 'copilot',
              model: usage.model,
              promptTokens: usage.promptTokens,
              completionTokens: usage.completionTokens,
              totalTokens: usage.totalTokens,
              estimatedCostUsd: usage.estimatedCostUsd,
              costTag: 'copilot.chat',
            });
            await audit(db, {
              tenantId: org.id,
              actorId: session.actorId,
              action: 'copilot.chat',
              entityType: 'copilot',
              entityId: 'copilot',
              payload: {
                model: usage.model,
                totalTokens: usage.totalTokens,
                groundedSources: contextTickets.length,
              },
            });
          });
        } catch {
          // Delivery already succeeded; operational monitoring owns ledger-write failures.
        }
      }
    },
  });

  return new Response(responseStream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}
