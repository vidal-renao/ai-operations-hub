import { WorkflowGraphSchema } from './schema.js';
import type { WorkflowGraph } from './schema.js';

export type ValidationResult =
  | { ok: true; graph: WorkflowGraph }
  | { ok: false; errors: string[] };

/**
 * Full structural validation — the engine refuses to run a graph that fails this.
 * Checks (beyond Zod shape):
 *   - exactly one trigger node
 *   - unique node ids
 *   - every edge references existing nodes
 *   - branch nodes: outgoing edges labeled 'true'/'false', at most one of each
 *   - non-branch nodes: outgoing edges must NOT be labeled
 *   - no cycles (Kahn topological sort)
 *   - every node reachable from the trigger
 */
export function validateGraph(input: unknown): ValidationResult {
  const parsed = WorkflowGraphSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    };
  }
  const graph = parsed.data;
  const errors: string[] = [];

  const ids = new Set<string>();
  for (const node of graph.nodes) {
    if (ids.has(node.id)) errors.push(`duplicate node id: ${node.id}`);
    ids.add(node.id);
  }

  const triggers = graph.nodes.filter((n) => n.type === 'trigger');
  if (triggers.length !== 1) {
    errors.push(`graph must have exactly one trigger node, found ${triggers.length}`);
  }

  for (const edge of graph.edges) {
    if (!ids.has(edge.from)) errors.push(`edge ${edge.id}: unknown source node '${edge.from}'`);
    if (!ids.has(edge.to))   errors.push(`edge ${edge.id}: unknown target node '${edge.to}'`);
  }

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  for (const node of graph.nodes) {
    const outgoing = graph.edges.filter((e) => e.from === node.id);
    if (node.type === 'branch') {
      const labels = outgoing.map((e) => e.label);
      if (labels.some((l) => l === undefined)) {
        errors.push(`branch '${node.id}': all outgoing edges must be labeled true/false`);
      }
      if (labels.filter((l) => l === 'true').length > 1 || labels.filter((l) => l === 'false').length > 1) {
        errors.push(`branch '${node.id}': at most one outgoing edge per label`);
      }
    } else if (outgoing.some((e) => e.label !== undefined)) {
      errors.push(`node '${node.id}': only branch nodes may have labeled outgoing edges`);
    }
    if (node.type === 'trigger' && graph.edges.some((e) => e.to === node.id)) {
      errors.push(`trigger '${node.id}' must not have incoming edges`);
    }
  }

  // Cycle detection — Kahn.
  if (errors.length === 0) {
    const inDegree = new Map<string, number>([...ids].map((id) => [id, 0]));
    for (const e of graph.edges) inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
    const queue = [...ids].filter((id) => inDegree.get(id) === 0);
    let visited = 0;
    while (queue.length > 0) {
      const id = queue.shift() as string;
      visited++;
      for (const e of graph.edges.filter((x) => x.from === id)) {
        const d = (inDegree.get(e.to) ?? 0) - 1;
        inDegree.set(e.to, d);
        if (d === 0) queue.push(e.to);
      }
    }
    if (visited !== ids.size) errors.push('graph contains a cycle');
  }

  // Reachability from the trigger.
  if (errors.length === 0 && triggers[0]) {
    const reachable = new Set<string>([triggers[0].id]);
    const stack = [triggers[0].id];
    while (stack.length > 0) {
      const id = stack.pop() as string;
      for (const e of graph.edges.filter((x) => x.from === id)) {
        if (!reachable.has(e.to)) {
          reachable.add(e.to);
          stack.push(e.to);
        }
      }
    }
    for (const node of graph.nodes) {
      if (!reachable.has(node.id)) {
        errors.push(`node '${node.id}' (${nodeById.get(node.id)?.name}) is unreachable from the trigger`);
      }
    }
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, graph };
}
