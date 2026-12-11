import { describe, it, expect } from 'vitest';
import { validateGraph } from '../validate.js';
import { executeWorkflow, interpolate, resolvePath } from '../engine.js';
import type { EngineHandlers, RunContext, StepRecord } from '../engine.js';
import { referenceWorkflowGraph } from '../reference.js';
import type { WorkflowGraph } from '../schema.js';

// ── helpers ──────────────────────────────────────────────────────────────────

function ctx(trigger: Record<string, unknown> = {}): RunContext {
  return { tenantId: 't-1', runId: 'r-1', trigger, outputs: {} };
}

function stubHandlers(overrides: Partial<EngineHandlers> = {}): EngineHandlers & { recorded: StepRecord[] } {
  const recorded: StepRecord[] = [];
  return {
    recorded,
    action: async (node) => ({ handled: node.config.action }),
    ai: async () => ({ label: 'request' }),
    notify: async () => ({ notified: true }),
    onStep: async (step) => { recorded.push(step); },
    ...overrides,
  };
}

const minimalGraph: WorkflowGraph = {
  version: 1,
  nodes: [
    { id: 't', type: 'trigger', name: 'Start', position: { x: 0, y: 0 }, config: { event: 'manual' } },
    { id: 'n', type: 'notify', name: 'Log it', position: { x: 100, y: 0 }, config: { channel: 'log', message: 'hi {{trigger.who}}' } },
  ],
  edges: [{ id: 'e1', from: 't', to: 'n' }],
};

// ── validateGraph ────────────────────────────────────────────────────────────

describe('validateGraph', () => {
  it('accepts the minimal valid graph', () => {
    expect(validateGraph(minimalGraph).ok).toBe(true);
  });

  it('accepts the reference workflow graph', () => {
    const result = validateGraph(referenceWorkflowGraph);
    expect(result).toEqual(expect.objectContaining({ ok: true }));
  });

  it('rejects non-object input', () => {
    expect(validateGraph('nope').ok).toBe(false);
  });

  it('rejects a graph with zero triggers', () => {
    const g = { ...minimalGraph, nodes: minimalGraph.nodes.filter((n) => n.type !== 'trigger'), edges: [] };
    const result = validateGraph(g);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join()).toContain('exactly one trigger');
  });

  it('rejects two triggers', () => {
    const g = {
      ...minimalGraph,
      nodes: [...minimalGraph.nodes, { id: 't2', type: 'trigger', name: 'T2', position: { x: 0, y: 0 }, config: { event: 'manual' } }],
    };
    expect(validateGraph(g).ok).toBe(false);
  });

  it('rejects duplicate node ids', () => {
    const g = { ...minimalGraph, nodes: [...minimalGraph.nodes, minimalGraph.nodes[1]] };
    expect(validateGraph(g).ok).toBe(false);
  });

  it('rejects edges to unknown nodes', () => {
    const g = { ...minimalGraph, edges: [{ id: 'e1', from: 't', to: 'ghost' }] };
    expect(validateGraph(g).ok).toBe(false);
  });

  it('rejects cycles', () => {
    const g: WorkflowGraph = {
      version: 1,
      nodes: [
        { id: 't', type: 'trigger', name: 'T', position: { x: 0, y: 0 }, config: { event: 'manual' } },
        { id: 'a', type: 'notify', name: 'A', position: { x: 0, y: 0 }, config: { channel: 'log', message: 'a' } },
        { id: 'b', type: 'notify', name: 'B', position: { x: 0, y: 0 }, config: { channel: 'log', message: 'b' } },
      ],
      edges: [
        { id: 'e1', from: 't', to: 'a' },
        { id: 'e2', from: 'a', to: 'b' },
        { id: 'e3', from: 'b', to: 'a' },
      ],
    };
    const result = validateGraph(g);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join()).toContain('cycle');
  });

  it('rejects unreachable nodes', () => {
    const g: WorkflowGraph = {
      ...minimalGraph,
      nodes: [...minimalGraph.nodes, { id: 'island', type: 'notify', name: 'Island', position: { x: 0, y: 0 }, config: { channel: 'log', message: 'x' } }],
    };
    const result = validateGraph(g);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join()).toContain('unreachable');
  });

  it('rejects unlabeled edges leaving a branch', () => {
    const g: WorkflowGraph = {
      version: 1,
      nodes: [
        { id: 't', type: 'trigger', name: 'T', position: { x: 0, y: 0 }, config: { event: 'manual' } },
        { id: 'br', type: 'branch', name: 'Br', position: { x: 0, y: 0 }, config: { path: 'trigger.x', op: 'exists' } },
        { id: 'n', type: 'notify', name: 'N', position: { x: 0, y: 0 }, config: { channel: 'log', message: 'n' } },
      ],
      edges: [
        { id: 'e1', from: 't', to: 'br' },
        { id: 'e2', from: 'br', to: 'n' }, // missing label
      ],
    };
    expect(validateGraph(g).ok).toBe(false);
  });

  it('rejects labeled edges leaving a non-branch node', () => {
    const g: WorkflowGraph = {
      ...minimalGraph,
      edges: [{ id: 'e1', from: 't', to: 'n', label: 'true' }],
    };
    expect(validateGraph(g).ok).toBe(false);
  });
});

// ── interpolation ────────────────────────────────────────────────────────────

describe('interpolate / resolvePath', () => {
  it('resolves trigger paths', () => {
    const c = ctx({ subject: 'Printer on fire' });
    expect(resolvePath(c, 'trigger.subject')).toBe('Printer on fire');
  });

  it('resolves output paths including ids with dashes', () => {
    const c = ctx();
    c.outputs['create-ticket'] = { id: 'abc-123' };
    expect(resolvePath(c, 'outputs.create-ticket.id')).toBe('abc-123');
  });

  it('interpolates templates and stringifies objects', () => {
    const c = ctx({ who: 'world' });
    c.outputs['n1'] = { count: 2 };
    expect(interpolate(c, 'hi {{trigger.who}}, n={{outputs.n1.count}}')).toBe('hi world, n=2');
  });

  it('renders missing paths as empty string', () => {
    expect(interpolate(ctx(), 'x{{trigger.nope}}y')).toBe('xy');
  });
});

// ── executeWorkflow ──────────────────────────────────────────────────────────

describe('executeWorkflow', () => {
  it('refuses to run an invalid graph (gate condition 4)', async () => {
    const h = stubHandlers();
    const result = await executeWorkflow({ version: 1, nodes: [], edges: [] }, ctx(), h);
    expect(result.status).toBe('failed');
    expect(result.error).toContain('validation failed');
    expect(h.recorded).toHaveLength(0);
  });

  it('runs the minimal graph and records every step (gate condition 2)', async () => {
    const h = stubHandlers();
    const result = await executeWorkflow(minimalGraph, ctx({ who: 'ops' }), h);
    expect(result.status).toBe('succeeded');
    expect(result.steps.map((s) => [s.nodeId, s.status])).toEqual([
      ['t', 'ok'],
      ['n', 'ok'],
    ]);
    // onStep called once per step — this is what the worker persists
    expect(h.recorded).toHaveLength(2);
  });

  it('fails fast when a handler throws, recording the error step', async () => {
    const h = stubHandlers({
      notify: async () => { throw new Error('boom'); },
    });
    const result = await executeWorkflow(minimalGraph, ctx(), h);
    expect(result.status).toBe('failed');
    expect(result.error).toContain('boom');
    expect(result.steps.at(-1)?.status).toBe('error');
  });

  it('keeps the SQL and parameters of a failed query out of the step and run errors', async () => {
    const h = stubHandlers({
      notify: async () => { throw new Error('Failed query: select * from "hub"."itsm_ticket" where $1\nparams: confidential'); },
    });
    const result = await executeWorkflow(minimalGraph, ctx(), h);
    expect(result.status).toBe('failed');
    expect(JSON.stringify([result, h.recorded])).not.toMatch(/Failed query|confidential|itsm_ticket/);
    expect(result.steps.at(-1)?.error).toBe('database query failed');
  });

  it('branch true path executes assign; false path skips it', async () => {
    for (const [label, expectAssign] of [['incident', 'ok'], ['question', 'skipped']] as const) {
      const h = stubHandlers({ ai: async () => ({ label }) });
      const result = await executeWorkflow(
        referenceWorkflowGraph,
        ctx({ from: 'a@b.c', subject: 'S', body: 'B', attachmentText: 'T' }),
        h,
      );
      expect(result.status).toBe('succeeded');
      const assignStep = result.steps.find((s) => s.nodeId === 'assign');
      expect(assignStep?.status).toBe(expectAssign);
      // respond + notify run on BOTH paths (convergence after branch)
      expect(result.steps.find((s) => s.nodeId === 'respond')?.status).toBe('ok');
      expect(result.steps.find((s) => s.nodeId === 'notify')?.status).toBe('ok');
    }
  });

  it('reference workflow: all 8 nodes recorded, outputs flow between nodes', async () => {
    const seen: string[] = [];
    const h = stubHandlers({
      action: async (node, c) => {
        seen.push(node.config.action);
        if (node.config.action === 'itsm.create_ticket') {
          // title should be interpolated by the worker handler; engine passes raw ctx
          expect(resolvePath(c, 'outputs.classify.label')).toBe('incident');
          return { id: 'tk-1', ticketNumber: 'T-0001' };
        }
        return { done: true };
      },
      ai: async () => ({ label: 'incident' }),
    });
    const result = await executeWorkflow(
      referenceWorkflowGraph,
      ctx({ from: 'user@acme.com', subject: 'VPN down', body: 'help', attachmentText: 'log dump' }),
      h,
    );
    expect(result.status).toBe('succeeded');
    expect(result.steps).toHaveLength(8);
    expect(seen).toEqual(['ocr.extract', 'itsm.create_ticket', 'itsm.assign_ticket', 'email.respond']);
  });
});
