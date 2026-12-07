import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { router, permissionProcedure } from '../trpc.js';
import {
  withTenant, getOrganizationBySlug,
  getTicket, listComments, addComment,
  writeCostEntry, getDailyTokenUsage,
  audit,
} from '@hub/db';
import { complete } from '@hub/ai';

/** Tokens/day per tenant before requests are throttled (T-0402). */
const DAILY_TOKEN_LIMIT = 100_000;

export const copilotRouter = router({
  /**
   * Summarizes a ticket using AI, posts result as a comment, writes audit + cost — same tx.
   * Gated by ai.action.execute (T-0405).
   */
  summarize: permissionProcedure('ai.action.execute')
    .input(
      z.object({
        tenantSlug: z.string().min(1),
        ticketId:   z.string().uuid(),
      }),
    )
    .output(
      z.object({
        commentId: z.string(),
        summary:   z.string(),
        usage:     z.object({
          model:            z.string(),
          promptTokens:     z.number(),
          completionTokens: z.number(),
          totalTokens:      z.number(),
          estimatedCostUsd: z.number(),
        }),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const org = await getOrganizationBySlug(input.tenantSlug);
      if (!org) throw new TRPCError({ code: 'NOT_FOUND', message: 'Tenant not found' });

      // T-0402 rate-limit check (read outside tx — approximate, fast)
      const dailyTokens = await withTenant(org.id, (db) =>
        getDailyTokenUsage(db, org.id),
      );
      if (dailyTokens >= DAILY_TOKEN_LIMIT) {
        throw new TRPCError({
          code: 'TOO_MANY_REQUESTS',
          message: `Daily AI token limit (${DAILY_TOKEN_LIMIT.toLocaleString()}) reached for this tenant.`,
        });
      }

      // Fetch ticket + comments for context (inside tenant tx)
      const { ticket, comments } = await withTenant(org.id, async (db) => {
        const t = await getTicket(db, org.id, input.ticketId);
        if (!t) throw new TRPCError({ code: 'NOT_FOUND', message: 'Ticket not found' });
        const c = await listComments(db, org.id, input.ticketId);
        return { ticket: t, comments: c };
      });

      // Build prompt from ticket data
      const commentText = comments
        .map((c) => `[${c.createdAt.toISOString()}] ${c.authorId}: ${c.body}`)
        .join('\n');

      const system =
        'You are an IT support assistant. Summarize the following ticket concisely in 2-3 sentences, ' +
        'highlighting the issue, current status, and any next steps mentioned in the comments. ' +
        'Respond only with the summary — no preamble or formatting.';

      const userMessage =
        `Ticket: ${ticket.ticketNumber} — ${ticket.title}\n` +
        `Status: ${ticket.status}  Priority: ${ticket.priority}\n` +
        (ticket.description ? `Description:\n${ticket.description}\n` : '') +
        (commentText ? `\nComments:\n${commentText}` : '');

      // AI call — outside tenant tx to avoid holding tx open during HTTP call
      const { text: summary, usage } = await complete({
        tenantId: org.id,
        agentId:  'copilot',
        costTag:  'copilot.summarize',
        messages: [{ role: 'user', content: userMessage }],
        system,
      });

      // Post comment + audit + cost — all in same tenant tx (T-0405 gate condition 4)
      const comment = await withTenant(org.id, async (db) => {
        const c = await addComment(db, {
          tenantId: org.id,
          ticketId: input.ticketId,
          authorId: ctx.actorId,
          body:     `**AI Summary**\n\n${summary}`,
        });

        await audit(db, {
          tenantId:   org.id,
          actorId:    ctx.actorId,
          action:     'ai.summarize',
          entityType: 'itsm_ticket',
          entityId:   input.ticketId,
          payload:    { model: usage.model, promptTokens: usage.promptTokens, completionTokens: usage.completionTokens },
        });

        await writeCostEntry(db, {
          tenantId:         org.id,
          agentId:          'copilot',
          model:            usage.model,
          promptTokens:     usage.promptTokens,
          completionTokens: usage.completionTokens,
          totalTokens:      usage.totalTokens,
          estimatedCostUsd: usage.estimatedCostUsd,
          costTag:          'copilot.summarize',
        });

        return c;
      });

      return { commentId: comment.id, summary, usage };
    }),
});
