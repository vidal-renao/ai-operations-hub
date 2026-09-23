import type { WorkflowGraph } from './schema.js';

/**
 * T-0505 — Reference workflow (Acceptance §3):
 * Email → OCR → Classify → Create Ticket → (incident?) Assign → Respond → Notify.
 *
 * Trigger payload contract (email.received):
 *   { from: string, subject: string, body: string, attachmentText?: string }
 */
export const referenceWorkflowGraph: WorkflowGraph = {
  version: 1,
  nodes: [
    {
      id: 'trigger-email',
      type: 'trigger',
      name: 'Email received',
      position: { x: 0, y: 120 },
      config: { event: 'email.received' },
    },
    {
      id: 'ocr',
      type: 'action',
      name: 'OCR attachment',
      position: { x: 200, y: 120 },
      config: {
        action: 'ocr.extract',
        params: { source: '{{trigger.attachmentText}}' },
      },
    },
    {
      id: 'classify',
      type: 'ai',
      name: 'Classify email',
      position: { x: 400, y: 120 },
      config: {
        task: 'classify',
        prompt:
          'Classify this support email.\nSubject: {{trigger.subject}}\nBody: {{trigger.body}}\nAttachment text: {{outputs.ocr.text}}',
        labels: ['incident', 'request', 'question'],
      },
    },
    {
      id: 'create-ticket',
      type: 'action',
      name: 'Create ticket',
      position: { x: 600, y: 120 },
      config: {
        action: 'itsm.create_ticket',
        params: {
          title: '{{trigger.subject}}',
          description:
            'From: {{trigger.from}}\n\n{{trigger.body}}\n\n--- OCR ---\n{{outputs.ocr.text}}\n\nCategory: {{outputs.classify.label}}',
          priority: 'medium',
        },
      },
    },
    {
      id: 'is-incident',
      type: 'branch',
      name: 'Is incident?',
      position: { x: 800, y: 120 },
      config: { path: 'outputs.classify.label', op: 'eq', value: 'incident' },
    },
    {
      id: 'assign',
      type: 'action',
      name: 'Assign to ops',
      position: { x: 1000, y: 40 },
      config: {
        action: 'itsm.assign_ticket',
        params: { ticketIdPath: 'outputs.create-ticket.id', assigneeId: 'ops-team' },
      },
    },
    {
      id: 'respond',
      type: 'action',
      name: 'Respond to sender',
      position: { x: 1200, y: 120 },
      config: {
        action: 'email.respond',
        params: {
          to: '{{trigger.from}}',
          body: 'We received your message "{{trigger.subject}}" and created ticket {{outputs.create-ticket.ticketNumber}}. Category: {{outputs.classify.label}}.',
        },
      },
    },
    {
      id: 'notify',
      type: 'notify',
      name: 'Notify on ticket',
      position: { x: 1400, y: 120 },
      config: {
        channel: 'ticket_comment',
        message: 'Workflow processed inbound email from {{trigger.from}} — classified as {{outputs.classify.label}}, auto-response sent.',
        ticketIdPath: 'outputs.create-ticket.id',
      },
    },
  ],
  edges: [
    { id: 'e1', from: 'trigger-email', to: 'ocr' },
    { id: 'e2', from: 'ocr', to: 'classify' },
    { id: 'e3', from: 'classify', to: 'create-ticket' },
    { id: 'e4', from: 'create-ticket', to: 'is-incident' },
    { id: 'e5', from: 'is-incident', to: 'assign', label: 'true' },
    { id: 'e6', from: 'is-incident', to: 'respond', label: 'false' },
    { id: 'e7', from: 'assign', to: 'respond' },
    { id: 'e8', from: 'respond', to: 'notify' },
  ],
};

/** System workflow installed lazily per tenant by the SLA monitor. */
export const slaBreachWorkflowGraph: WorkflowGraph = {
  version: 1,
  nodes: [
    {
      id: 'trigger-sla-breach',
      type: 'trigger',
      name: 'SLA breach detected',
      position: { x: 0, y: 80 },
      config: { event: 'manual' },
    },
    {
      id: 'notify-ticket',
      type: 'notify',
      name: 'Post escalation comment',
      position: { x: 260, y: 80 },
      config: {
        channel: 'ticket_comment',
        message: 'SLA breached for {{trigger.ticketNumber}} ({{trigger.priority}}). Escalation queued automatically.',
        ticketIdPath: 'trigger.ticketId',
      },
    },
  ],
  edges: [{ id: 'sla-e1', from: 'trigger-sla-breach', to: 'notify-ticket' }],
};
