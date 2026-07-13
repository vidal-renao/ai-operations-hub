import { describe, it, expect } from 'vitest';
import { allowedTools, buildAgentSystemPrompt, AgentToolsSchema, type AgentTool } from './runtime';

const TOOLS: AgentTool[] = [
  { name: 'itsm.create_ticket', requiredPermission: 'itsm.ticket.create' },
  { name: 'itsm.close_ticket', requiredPermission: 'itsm.ticket.close' },
  { name: 'crm.create_contact', requiredPermission: 'crm.record.create' },
];

describe('agent permission ceiling (T-0601, security)', () => {
  it('grants a tool only when BOTH caller and agent allow it', () => {
    const out = allowedTools(TOOLS, ['itsm.ticket.create', 'itsm.ticket.close'], ['itsm.ticket.create']);
    expect(out.map((t) => t.name)).toEqual(['itsm.create_ticket']);
  });

  it('excludes a tool the agent is granted but the caller is not (caller ceiling)', () => {
    const out = allowedTools(TOOLS, ['itsm.ticket.create'], ['itsm.ticket.create', 'itsm.ticket.close']);
    expect(out.map((t) => t.name)).toEqual(['itsm.create_ticket']);
  });

  it('a wildcard caller still cannot exceed the agent ceiling', () => {
    const out = allowedTools(TOOLS, ['*'], ['itsm.*']);
    // agent limited to itsm.* → crm tool excluded even though caller is '*'
    expect(out.map((t) => t.name).sort()).toEqual(['itsm.close_ticket', 'itsm.create_ticket']);
  });

  it('grants nothing when the agent has no permissions (prompt-injection safe)', () => {
    expect(allowedTools(TOOLS, ['*'], [])).toEqual([]);
  });

  it('grants everything only when both sides are wildcard', () => {
    expect(allowedTools(TOOLS, ['*'], ['*']).length).toBe(3);
  });
});

describe('agent system prompt', () => {
  it('states identity, objective and lists ONLY allowed tools', () => {
    const p = buildAgentSystemPrompt(
      { name: 'Deskbot', specialty: 'IT support agent', objective: 'Resolve tickets fast' },
      ['itsm.create_ticket'],
      [],
    );
    expect(p).toContain('You are Deskbot, a IT support agent');
    expect(p).toContain('Resolve tickets fast');
    expect(p).toContain('itsm.create_ticket');
  });

  it('says it has no tools when the allowed set is empty (never claims phantom tools)', () => {
    const p = buildAgentSystemPrompt({ name: 'Readonly' }, [], []);
    expect(p).toContain('no action tools');
  });

  it('injects numbered tenant context chunks when present', () => {
    const p = buildAgentSystemPrompt({ name: 'X' }, [], ['ticket 42 is open', 'SLA is 4h']);
    expect(p).toContain('[1] ticket 42 is open');
    expect(p).toContain('[2] SLA is 4h');
  });
});

describe('AgentToolsSchema', () => {
  it('defaults to [] and validates entries', () => {
    expect(AgentToolsSchema.parse(undefined)).toEqual([]);
    expect(() => AgentToolsSchema.parse([{ name: '', requiredPermission: 'x' }])).toThrow();
  });
});
