import { validateGraph } from './validate.js';
import type { ActionNode, AiNode, BranchNode, NotifyNode, WorkflowGraph, WorkflowNode } from './schema.js';

/**
 * T-0502 — Workflow engine.
 * Pure orchestration: no DB, no AI SDK, no Redis. The caller (worker) injects
 * handlers for action/ai/notify nodes and a step sink for persistence, so the
 * engine stays testable and the worker owns all tenant-scoped side effects.
 */

export interface RunContext {
  tenantId: string;
  runId: string;
  /** Trigger payload — addressable in templates as {{trigger.*}}. */
  trigger: Record<string, unknown>;
  /** Node outputs — addressable as {{outputs.<nodeId>.*}}. */
  outputs: Record<string, unknown>;
}

export interface StepRecord {
  nodeId: string;
  nodeType: WorkflowNode['type'];
  name: string;
  status: 'ok' | 'error' | 'skipped';
  startedAt: string;
  finishedAt: string;
  output?: unknown;
  error?: string;
}

export interface EngineHandlers {
  action(node: ActionNode, ctx: RunContext): Promise<unknown>;
  ai(node: AiNode, ctx: RunContext): Promise<unknown>;
  notify(node: NotifyNode, ctx: RunContext): Promise<unknown>;
  /** Called after EVERY step (including skipped) — persist to workflow_run.steps here. */
  onStep(step: StepRecord): Promise<void>;
}

export interface RunResult {
  status: 'succeeded' | 'failed';
  steps: StepRecord[];
  error?: string;
}

/** Database query errors (drizzle >=0.45) put the SQL and its parameters in the message. */
function stepErrorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.includes('Failed query:') ? 'database query failed' : message;
}

/** Resolve a dot-path like 'outputs.classify-1.label' against the context. */
export function resolvePath(ctx: RunContext, path: string): unknown {
  let cur: unknown = { trigger: ctx.trigger, outputs: ctx.outputs };
  for (const part of path.split('.')) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** Replace {{dot.path}} placeholders in a template with context values. */
export function interpolate(ctx: RunContext, template: string): string {
  return template.replace(/\{\{\s*([\w.$-]+)\s*\}\}/g, (_m, path: string) => {
    const value = resolvePath(ctx, path);
    if (value === undefined || value === null) return '';
    return typeof value === 'string' ? value : JSON.stringify(value);
  });
}

/** Deep-interpolate string values inside a params object. */
export function interpolateParams(
  ctx: RunContext,
  params: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    out[key] = typeof value === 'string' ? interpolate(ctx, value) : value;
  }
  return out;
}

function evaluateBranch(node: BranchNode, ctx: RunContext): boolean {
  const actual = resolvePath(ctx, node.config.path);
  const expected = node.config.value;
  switch (node.config.op) {
    case 'exists':   return actual !== undefined && actual !== null;
    case 'eq':       return actual === expected;
    case 'neq':      return actual !== expected;
    case 'contains': return typeof actual === 'string' && typeof expected === 'string'
      ? actual.toLowerCase().includes(expected.toLowerCase())
      : Array.isArray(actual) && actual.includes(expected);
    case 'gt':       return typeof actual === 'number' && typeof expected === 'number' && actual > expected;
    case 'lt':       return typeof actual === 'number' && typeof expected === 'number' && actual < expected;
  }
}

/**
 * Executes a validated graph. Walks from the trigger in topological order;
 * branch nodes activate only their matching labeled edge, pruned paths are
 * recorded as 'skipped'. Any node error fails the run (fail-fast).
 */
export async function executeWorkflow(
  graphInput: unknown,
  ctx: RunContext,
  handlers: EngineHandlers,
): Promise<RunResult> {
  const validation = validateGraph(graphInput);
  if (!validation.ok) {
    return {
      status: 'failed',
      steps: [],
      error: `graph validation failed: ${validation.errors.join('; ')}`,
    };
  }
  const graph: WorkflowGraph = validation.graph;

  // Topological order (validated acyclic).
  const order: string[] = [];
  const inDegree = new Map<string, number>(graph.nodes.map((n) => [n.id, 0]));
  for (const e of graph.edges) inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
  const queue = graph.nodes.filter((n) => inDegree.get(n.id) === 0).map((n) => n.id);
  while (queue.length > 0) {
    const id = queue.shift() as string;
    order.push(id);
    for (const e of graph.edges.filter((x) => x.from === id)) {
      const d = (inDegree.get(e.to) ?? 0) - 1;
      inDegree.set(e.to, d);
      if (d === 0) queue.push(e.to);
    }
  }

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const trigger = graph.nodes.find((n) => n.type === 'trigger') as WorkflowNode;
  // Edge is active once its source node executed OK (and, for branches, matches the outcome).
  const activeEdges = new Set<string>();
  const executed = new Set<string>();
  const steps: StepRecord[] = [];

  const record = async (step: StepRecord): Promise<void> => {
    steps.push(step);
    await handlers.onStep(step);
  };

  for (const id of order) {
    const node = nodeById.get(id) as WorkflowNode;
    const isTrigger = node.id === trigger.id;
    const activated = isTrigger ||
      graph.edges.some((e) => e.to === node.id && activeEdges.has(e.id));

    const startedAt = new Date().toISOString();

    if (!activated) {
      await record({
        nodeId: node.id, nodeType: node.type, name: node.name,
        status: 'skipped', startedAt, finishedAt: startedAt,
      });
      continue;
    }

    try {
      let output: unknown;
      let branchOutcome: boolean | undefined;

      switch (node.type) {
        case 'trigger':
          output = ctx.trigger;
          break;
        case 'action':
          output = await handlers.action(node, ctx);
          break;
        case 'ai':
          output = await handlers.ai(node, ctx);
          break;
        case 'branch':
          branchOutcome = evaluateBranch(node, ctx);
          output = { outcome: branchOutcome };
          break;
        case 'notify':
          output = await handlers.notify(node, ctx);
          break;
      }

      ctx.outputs[node.id] = output;
      executed.add(node.id);

      for (const e of graph.edges.filter((x) => x.from === node.id)) {
        if (node.type === 'branch') {
          if (e.label === (branchOutcome ? 'true' : 'false')) activeEdges.add(e.id);
        } else {
          activeEdges.add(e.id);
        }
      }

      await record({
        nodeId: node.id, nodeType: node.type, name: node.name,
        status: 'ok', startedAt, finishedAt: new Date().toISOString(), output,
      });
    } catch (err) {
      const message = stepErrorMessage(err);
      await record({
        nodeId: node.id, nodeType: node.type, name: node.name,
        status: 'error', startedAt, finishedAt: new Date().toISOString(), error: message,
      });
      return { status: 'failed', steps, error: `node '${node.id}' (${node.name}): ${message}` };
    }
  }

  return { status: 'succeeded', steps };
}
