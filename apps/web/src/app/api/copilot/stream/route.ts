import { getOrganizationBySlug, withTenant, listTickets, writeCostEntry, getDailyTokenUsage } from '@hub/db';
import { stream as aiStream } from '@hub/ai';
import type { AiMessage } from '@hub/ai';
import { hasPermission } from '@hub/core';
import { getSession } from '@/lib/auth';

const DAILY_TOKEN_LIMIT = 100_000;

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request): Promise<Response> {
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

  // AUTH_MODE=entra: the caller must hold a membership in THIS tenant with ai.copilot.use
  // (T-1053 task 6). In demo mode the session is the demo owner, so this is a no-op.
  const session = await getSession({ tenantSlug, request: req });
  if (!session.authenticated) return new Response('Unauthorized', { status: 401 });
  if (!session.member || !hasPermission(session.permissions, 'ai.copilot.use')) {
    return new Response('Forbidden', { status: 403 });
  }

  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) return new Response('Tenant not found', { status: 404 });

  // T-0402 rate-limit check
  const dailyTokens = await withTenant(org.id, (db) => getDailyTokenUsage(db, org.id));
  if (dailyTokens >= DAILY_TOKEN_LIMIT) {
    return new Response(
      JSON.stringify({ error: 'daily_token_limit_reached' }),
      { status: 429, headers: { 'Content-Type': 'application/json' } },
    );
  }

  // Fetch tenant context — recent tickets for grounding (T-0404)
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

  const messages: AiMessage[] = [
    ...history,
    { role: 'user', content: message },
  ];

  const encoder = new TextEncoder();

  let finalUsage: Awaited<ReturnType<typeof aiStream>> | null = null;

  const responseStream = new ReadableStream({
    async start(controller) {
      // Emit grounded event first so the UI can show the indicator immediately
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({ type: 'grounded', sources: contextTickets.length })}\n\n`,
        ),
      );

      try {
        finalUsage = await aiStream({
          tenantId: org.id,
          agentId:  'copilot',
          costTag:  'copilot.chat',
          messages,
          system:   systemPrompt,
          onChunk(text) {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ type: 'delta', content: text })}\n\n`),
            );
          },
        });

        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: 'done', usage: finalUsage })}\n\n`,
          ),
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'AI error';
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: 'error', message: msg })}\n\n`),
        );
      } finally {
        controller.close();
      }

      // Write cost entry after stream completes (T-0402)
      if (finalUsage) {
        const usage = finalUsage;
        try {
          await withTenant(org.id, (db) =>
            writeCostEntry(db, {
              tenantId:         org.id,
              agentId:          'copilot',
              model:            usage.model,
              promptTokens:     usage.promptTokens,
              completionTokens: usage.completionTokens,
              totalTokens:      usage.totalTokens,
              estimatedCostUsd: usage.estimatedCostUsd,
              costTag:          'copilot.chat',
            }),
          );
        } catch {
          // Cost write failure is non-fatal — stream already delivered to client
        }
      }
    },
  });

  return new Response(responseStream, {
    headers: {
      'Content-Type':  'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection':    'keep-alive',
    },
  });
}
