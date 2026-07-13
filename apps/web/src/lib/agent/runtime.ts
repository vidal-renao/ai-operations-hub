import { z } from 'zod';
import { hasPermission } from '@hub/core';

/**
 * Agent runtime — the security & prompt decision logic (T-0601, FR-AI-02).
 *
 * Kept PURE (no I/O): the router does embed/RAG/complete/persist following the copilot pattern
 * (no HTTP inside a DB tx), and calls these helpers for the decisions. That makes the
 * security-critical logic — the permission ceiling — fully unit-testable with no mocking.
 */

/** A tool an agent may call. An allowlist entry — never a free-form command. */
export const AgentToolSchema = z.object({
  name:               z.string().min(1),          // e.g. 'itsm.create_ticket'
  requiredPermission: z.string().min(1),          // e.g. 'itsm.ticket.create'
});
export type AgentTool = z.infer<typeof AgentToolSchema>;

export const AgentToolsSchema = z.array(AgentToolSchema).default([]);

/**
 * The agent's effective tools = declared tools that BOTH the caller AND the agent's own
 * permission ceiling allow (defense in depth).
 *
 * - Intersecting with the caller means an agent can never act beyond the human running it.
 * - Intersecting with `agentPermissions` means prompt-injection can't make the agent invoke a
 *   tool it was never granted — the ceiling is data, not something the model can talk its way past.
 */
export function allowedTools(
  declared: readonly AgentTool[],
  callerPermissions: readonly string[],
  agentPermissions: readonly string[],
): AgentTool[] {
  return declared.filter(
    (t) =>
      hasPermission(callerPermissions, t.requiredPermission) &&
      hasPermission(agentPermissions, t.requiredPermission),
  );
}

export interface AgentIdentity {
  name:          string;
  specialty?:    string | null;
  objective?:    string | null;
  systemPrompt?: string | null;
}

/**
 * Builds the system prompt from the agent's identity, its *allowed* tool names, and
 * tenant-scoped retrieval context. Retrieval is the only external knowledge injected — the
 * prompt never claims tools the ceiling didn't grant.
 */
export function buildAgentSystemPrompt(
  agent: AgentIdentity,
  allowedToolNames: readonly string[],
  contextChunks: readonly string[],
): string {
  const lines: string[] = [];
  lines.push(`You are ${agent.name}${agent.specialty ? `, a ${agent.specialty}` : ''}.`);
  if (agent.objective) lines.push(`Your objective: ${agent.objective}`);
  if (agent.systemPrompt) lines.push(agent.systemPrompt);

  lines.push(
    allowedToolNames.length > 0
      ? `You may use these tools when helpful: ${allowedToolNames.join(', ')}. Never claim to use a tool not in this list.`
      : 'You have no action tools available; answer from knowledge and context only.',
  );

  if (contextChunks.length > 0) {
    lines.push(
      'Relevant context from this organization (use it; do not invent facts beyond it):\n' +
        contextChunks.map((c, i) => `[${i + 1}] ${c}`).join('\n'),
    );
  }

  lines.push('Answer concisely and only within this organization’s scope.');
  return lines.join('\n\n');
}
