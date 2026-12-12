'use client';

import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { validateGraph } from '@hub/workflow';
import type { WorkflowGraph, WorkflowNode } from '@hub/workflow';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';
import { NodeEditor } from './node-editor';
import { RunPanel } from './run-panel';

const NODE_W = 160;
const NODE_H = 56;

const TYPE_BAR: Record<WorkflowNode['type'], string> = {
  trigger: 'bg-primary',
  action:  'bg-blue-500',
  ai:      'bg-purple-500',
  branch:  'bg-amber-500',
  notify:  'bg-green-500',
};

function defaultNode(type: WorkflowNode['type'], n: number): WorkflowNode {
  const base = { id: `${type}-${n}`, name: `${type} ${n}`, position: { x: 40 + n * 30, y: 40 + n * 30 } };
  switch (type) {
    case 'trigger': return { ...base, type, config: { event: 'manual' } };
    case 'action':  return { ...base, type, config: { action: 'itsm.create_ticket', params: {} } };
    case 'ai':      return { ...base, type, config: { task: 'complete', prompt: 'Summarize: {{trigger.body}}' } };
    case 'branch':  return { ...base, type, config: { path: 'trigger.subject', op: 'exists' } };
    case 'notify':  return { ...base, type, config: { channel: 'log', message: 'Done: {{trigger.subject}}' } };
  }
}

interface Props {
  tenantSlug: string;
  workflowId: string;
  initialGraph: unknown;
  messages: Record<string, unknown>;
}

export function WorkflowBuilder({ tenantSlug, workflowId, initialGraph, messages }: Props) {
  const parsed = validateGraph(initialGraph);
  const [graph, setGraph] = useState<WorkflowGraph>(
    parsed.ok ? parsed.graph : { version: 1, nodes: [], edges: [] },
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const dragRef = useRef<{ nodeId: string; dx: number; dy: number } | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const nodeCounter = useRef(graph.nodes.length);

  const t = (key: string): string => msg(messages, key);

  const saveMutation = useMutation({
    ...trpc.workflow.update.mutationOptions(),
    onSuccess() { setSaved(true); setErrors([]); },
    onError(err) { setErrors([err.message]); },
  });

  function mutateGraph(fn: (g: WorkflowGraph) => WorkflowGraph): void {
    setSaved(false);
    setGraph((g) => fn(g));
  }

  function updateNode(id: string, patch: Partial<WorkflowNode>): void {
    mutateGraph((g) => ({
      ...g,
      nodes: g.nodes.map((n) => (n.id === id ? ({ ...n, ...patch } as WorkflowNode) : n)),
    }));
  }

  function addNode(type: WorkflowNode['type']): void {
    nodeCounter.current += 1;
    const node = defaultNode(type, nodeCounter.current);
    mutateGraph((g) => ({ ...g, nodes: [...g.nodes, node] }));
    setSelectedId(node.id);
  }

  function deleteNode(id: string): void {
    mutateGraph((g) => ({
      ...g,
      nodes: g.nodes.filter((n) => n.id !== id),
      edges: g.edges.filter((e) => e.from !== id && e.to !== id),
    }));
    if (selectedId === id) setSelectedId(null);
  }

  function deleteEdge(id: string): void {
    mutateGraph((g) => ({ ...g, edges: g.edges.filter((e) => e.id !== id) }));
    setSelectedEdgeId(null);
  }

  function handleNodeClick(node: WorkflowNode): void {
    if (connectFrom && connectFrom !== node.id) {
      const source = graph.nodes.find((n) => n.id === connectFrom);
      const edgeId = `e-${connectFrom}-${node.id}`;
      mutateGraph((g) => {
        if (g.edges.some((e) => e.id === edgeId)) return g;
        let label: 'true' | 'false' | undefined;
        if (source?.type === 'branch') {
          const hasTrue = g.edges.some((e) => e.from === connectFrom && e.label === 'true');
          label = hasTrue ? 'false' : 'true';
        }
        return {
          ...g,
          edges: [...g.edges, { id: edgeId, from: connectFrom, to: node.id, ...(label ? { label } : {}) }],
        };
      });
      setConnectFrom(null);
      return;
    }
    setSelectedId(node.id);
    setSelectedEdgeId(null);
  }

  function onPointerDown(e: React.PointerEvent, node: WorkflowNode): void {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = {
      nodeId: node.id,
      dx: e.clientX - rect.left - node.position.x,
      dy: e.clientY - rect.top - node.position.y,
    };
  }

  function onPointerMove(e: React.PointerEvent): void {
    const drag = dragRef.current;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!drag || !rect) return;
    const x = Math.max(0, e.clientX - rect.left - drag.dx);
    const y = Math.max(0, e.clientY - rect.top - drag.dy);
    updateNode(drag.nodeId, { position: { x, y } });
  }

  function onPointerUp(): void {
    dragRef.current = null;
  }

  function handleSave(): void {
    const result = validateGraph(graph);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors([]);
    saveMutation.mutate({ tenantSlug, id: workflowId, graph });
  }

  const selectedNode = graph.nodes.find((n) => n.id === selectedId) ?? null;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-small text-hub-slate-600">{t('builder.add_node')}:</span>
        {(['trigger', 'action', 'ai', 'branch', 'notify'] as const).map((type) => (
          <button
            key={type}
            onClick={() => addNode(type)}
            className="px-2.5 py-1 rounded-md border border-hub-slate-200 text-small text-ink hover:bg-hub-slate-100 transition-colors"
          >
            <span className={`inline-block w-2 h-2 rounded-full mr-1.5 ${TYPE_BAR[type]}`} aria-hidden />
            {t(`builder.node_types.${type}`)}
          </button>
        ))}
        <div className="flex-1" />
        {selectedEdgeId && (
          <button
            onClick={() => deleteEdge(selectedEdgeId)}
            className="px-2.5 py-1 rounded-md border border-red-200 text-small text-red-700 hover:bg-red-50 transition-colors"
          >
            {t('builder.delete_edge')}
          </button>
        )}
        <button
          onClick={handleSave}
          disabled={saveMutation.isPending}
          className="px-4 py-1.5 rounded-md bg-primary text-white text-small font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {saveMutation.isPending ? '…' : t('builder.save')}
        </button>
        {saved && <span className="text-small text-green-800" role="status">{t('builder.saved')}</span>}
      </div>

      {connectFrom && (
        <p className="text-small text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-1.5">
          {t('builder.connect_hint')}
        </p>
      )}

      {errors.length > 0 && (
        <div className="text-small text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2" role="alert">
          <p className="font-medium">{t('builder.validation_failed')}</p>
          <ul className="list-disc ml-4">
            {errors.map((err, i) => <li key={i}>{err}</li>)}
          </ul>
        </div>
      )}

      <div className="flex gap-4">
        {/* Canvas */}
        <div className="flex-1 border border-hub-slate-200 rounded-lg overflow-auto bg-hub-slate-50" style={{ height: 480 }}>
          <div
            ref={canvasRef}
            className="relative"
            style={{ width: 1600, height: 640 }}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerUp}
          >
            {/* Edges */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden>
              {graph.edges.map((edge) => {
                const from = graph.nodes.find((n) => n.id === edge.from);
                const to = graph.nodes.find((n) => n.id === edge.to);
                if (!from || !to) return null;
                const x1 = from.position.x + NODE_W;
                const y1 = from.position.y + NODE_H / 2;
                const x2 = to.position.x;
                const y2 = to.position.y + NODE_H / 2;
                const mx = (x1 + x2) / 2;
                const isSelected = edge.id === selectedEdgeId;
                return (
                  <g key={edge.id}>
                    <path
                      d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke={isSelected ? '#dc2626' : edge.label === 'false' ? '#f59e0b' : '#64748b'}
                      strokeWidth={isSelected ? 3 : 2}
                      className="pointer-events-auto cursor-pointer"
                      style={{ pointerEvents: 'stroke' }}
                      onClick={() => { setSelectedEdgeId(edge.id); setSelectedId(null); }}
                    />
                    {edge.label && (
                      <text x={mx} y={(y1 + y2) / 2 - 6} textAnchor="middle" className="text-[10px] fill-hub-slate-500">
                        {edge.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Nodes */}
            {graph.nodes.map((node) => (
              <div
                key={node.id}
                className={`absolute rounded-lg border bg-white shadow-sm select-none cursor-grab active:cursor-grabbing ${
                  node.id === selectedId ? 'border-primary ring-2 ring-primary/30' : 'border-hub-slate-200'
                } ${connectFrom === node.id ? 'ring-2 ring-amber-400' : ''}`}
                style={{ left: node.position.x, top: node.position.y, width: NODE_W, height: NODE_H }}
                onPointerDown={(e) => onPointerDown(e, node)}
                onClick={() => handleNodeClick(node)}
              >
                <div className={`h-1.5 rounded-t-lg ${TYPE_BAR[node.type]}`} aria-hidden />
                <div className="px-2 py-1 flex items-center justify-between gap-1">
                  <div className="min-w-0">
                    <p className="text-small font-medium text-ink truncate">{node.name}</p>
                    <p className="text-[10px] text-hub-slate-600">{t(`builder.node_types.${node.type}`)}</p>
                  </div>
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      title={t('builder.connect')}
                      onClick={(e) => { e.stopPropagation(); setConnectFrom(connectFrom === node.id ? null : node.id); }}
                      className="text-[11px] leading-none text-hub-slate-600 hover:text-primary"
                    >
                      ⤳
                    </button>
                    <button
                      title={t('builder.delete_node')}
                      onClick={(e) => { e.stopPropagation(); deleteNode(node.id); }}
                      className="text-[11px] leading-none text-hub-slate-600 hover:text-red-700"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Node editor */}
        <div className="w-80 shrink-0">
          {selectedNode ? (
            <NodeEditor
              key={selectedNode.id}
              node={selectedNode}
              onChange={(patch) => updateNode(selectedNode.id, patch)}
              t={t}
            />
          ) : (
            <p className="text-small text-hub-slate-600 border border-dashed border-hub-slate-200 rounded-lg p-4 text-center">
              {t('builder.no_selection')}
            </p>
          )}
        </div>
      </div>

      {/* Runs */}
      <RunPanel tenantSlug={tenantSlug} workflowId={workflowId} t={t} />
    </div>
  );
}
