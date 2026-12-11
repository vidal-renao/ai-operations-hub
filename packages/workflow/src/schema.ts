import { z } from 'zod';

/**
 * T-0501/T-0503 — Workflow DAG schema.
 * This is the SINGLE source of truth: the visual builder edits this JSON
 * and the engine executes it. There is no second representation.
 */

const Position = z.object({ x: z.number(), y: z.number() });

const NodeBase = z.object({
  id:       z.string().min(1),
  name:     z.string().min(1),
  position: Position.default({ x: 0, y: 0 }),
});

export const TriggerNodeSchema = NodeBase.extend({
  type: z.literal('trigger'),
  config: z.object({
    /** Event that starts the workflow. 'manual' = run button / API call with payload. */
    event: z.enum(['manual', 'email.received']),
  }),
});

export const ActionNodeSchema = NodeBase.extend({
  type: z.literal('action'),
  config: z.object({
    /** Registered action handler key, e.g. 'itsm.create_ticket'. */
    action: z.enum([
      'ocr.extract',
      'itsm.create_ticket',
      'itsm.assign_ticket',
      'email.respond',
      'doc.process',
    ]),
    /** Handler params. String values support {{dot.path}} interpolation. */
    params: z.record(z.string(), z.unknown()).default({}),
  }),
});

export const AiNodeSchema = NodeBase.extend({
  type: z.literal('ai'),
  config: z.object({
    task: z.enum(['classify', 'extract', 'complete']),
    /** Prompt template; supports {{trigger.x}} / {{outputs.nodeId.x}} interpolation. */
    prompt: z.string().min(1),
    /** classify: allowed labels. */
    labels: z.array(z.string().min(1)).optional(),
    /** extract: JSON schema (properties/required) for structured output. */
    schema: z.record(z.string(), z.unknown()).optional(),
    model: z.string().optional(),
  }),
});

export const BranchNodeSchema = NodeBase.extend({
  type: z.literal('branch'),
  config: z.object({
    /** Dot-path into the run context, e.g. 'outputs.classify-1.label'. */
    path: z.string().min(1),
    op: z.enum(['eq', 'neq', 'contains', 'gt', 'lt', 'exists']),
    value: z.union([z.string(), z.number(), z.boolean()]).optional(),
  }),
});

export const NotifyNodeSchema = NodeBase.extend({
  type: z.literal('notify'),
  config: z.object({
    channel: z.enum(['log', 'ticket_comment']),
    /** Message template; supports interpolation. */
    message: z.string().min(1),
    /** ticket_comment: dot-path to the ticket id, e.g. 'outputs.create-ticket.id'. */
    ticketIdPath: z.string().optional(),
  }),
});

export const WorkflowNodeSchema = z.discriminatedUnion('type', [
  TriggerNodeSchema,
  ActionNodeSchema,
  AiNodeSchema,
  BranchNodeSchema,
  NotifyNodeSchema,
]);

export const WorkflowEdgeSchema = z.object({
  id:   z.string().min(1),
  from: z.string().min(1),
  to:   z.string().min(1),
  /** Required on edges leaving a branch node: which outcome this edge follows. */
  label: z.enum(['true', 'false']).optional(),
});

export const WorkflowGraphSchema = z.object({
  version: z.literal(1),
  nodes: z.array(WorkflowNodeSchema).min(1),
  edges: z.array(WorkflowEdgeSchema),
});

export type TriggerNode  = z.infer<typeof TriggerNodeSchema>;
export type ActionNode   = z.infer<typeof ActionNodeSchema>;
export type AiNode       = z.infer<typeof AiNodeSchema>;
export type BranchNode   = z.infer<typeof BranchNodeSchema>;
export type NotifyNode   = z.infer<typeof NotifyNodeSchema>;
export type WorkflowNode = z.infer<typeof WorkflowNodeSchema>;
export type WorkflowEdge = z.infer<typeof WorkflowEdgeSchema>;
export type WorkflowGraph = z.infer<typeof WorkflowGraphSchema>;
