'use client';

import { useState } from 'react';
import type { WorkflowNode } from '@hub/workflow';

interface Props {
  node: WorkflowNode;
  onChange: (patch: Partial<WorkflowNode>) => void;
  t: (key: string) => string;
}

const inputCls =
  'w-full px-2 py-1.5 rounded-md border border-hub-slate-200 text-small text-ink bg-white focus:outline-none focus:ring-1 focus:ring-primary';
const labelCls = 'block text-small font-medium text-hub-slate-500 mt-3 mb-1';

/** Editable JSON textarea with local parse state — commits only valid JSON upward. */
function JsonField({ label, value, onCommit }: {
  label: string;
  value: unknown;
  onCommit: (parsed: Record<string, unknown>) => void;
}) {
  const [text, setText] = useState(() => JSON.stringify(value ?? {}, null, 2));
  const [invalid, setInvalid] = useState(false);

  function handleBlur(): void {
    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('not an object');
      setInvalid(false);
      onCommit(parsed as Record<string, unknown>);
    } catch {
      setInvalid(true);
    }
  }

  return (
    <>
      <label className={labelCls}>{label}</label>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={handleBlur}
        rows={5}
        spellCheck={false}
        className={`${inputCls} font-mono text-[11px] ${invalid ? 'border-red-400' : ''}`}
      />
    </>
  );
}

export function NodeEditor({ node, onChange, t }: Props) {
  function setConfig(patch: Record<string, unknown>): void {
    onChange({ config: { ...node.config, ...patch } } as Partial<WorkflowNode>);
  }

  return (
    <div className="border border-hub-slate-200 rounded-lg p-4 bg-white">
      <label className={`${labelCls} mt-0`}>{t('builder.name')}</label>
      <input className={inputCls} value={node.name} onChange={(e) => onChange({ name: e.target.value })} />

      {node.type === 'trigger' && (
        <>
          <label className={labelCls}>{t('builder.event')}</label>
          <select className={inputCls} value={node.config.event} onChange={(e) => setConfig({ event: e.target.value })}>
            <option value="manual">manual</option>
            <option value="email.received">email.received</option>
          </select>
        </>
      )}

      {node.type === 'action' && (
        <>
          <label className={labelCls}>{t('builder.action_kind')}</label>
          <select className={inputCls} value={node.config.action} onChange={(e) => setConfig({ action: e.target.value })}>
            <option value="ocr.extract">ocr.extract</option>
            <option value="itsm.create_ticket">itsm.create_ticket</option>
            <option value="itsm.assign_ticket">itsm.assign_ticket</option>
            <option value="email.respond">email.respond</option>
          </select>
          <JsonField label={t('builder.params')} value={node.config.params} onCommit={(params) => setConfig({ params })} />
        </>
      )}

      {node.type === 'ai' && (
        <>
          <label className={labelCls}>{t('builder.task')}</label>
          <select className={inputCls} value={node.config.task} onChange={(e) => setConfig({ task: e.target.value })}>
            <option value="classify">classify</option>
            <option value="extract">extract</option>
            <option value="complete">complete</option>
          </select>
          <label className={labelCls}>{t('builder.prompt')}</label>
          <textarea
            className={`${inputCls} font-mono text-[11px]`}
            rows={4}
            value={node.config.prompt}
            onChange={(e) => setConfig({ prompt: e.target.value })}
          />
          {node.config.task === 'classify' && (
            <>
              <label className={labelCls}>{t('builder.labels_csv')}</label>
              <input
                className={inputCls}
                value={(node.config.labels ?? []).join(', ')}
                onChange={(e) => setConfig({ labels: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
              />
            </>
          )}
          {node.config.task === 'extract' && (
            <JsonField label={t('builder.schema_json')} value={node.config.schema} onCommit={(schema) => setConfig({ schema })} />
          )}
          <label className={labelCls}>{t('builder.model')}</label>
          <input
            className={inputCls}
            value={node.config.model ?? ''}
            onChange={(e) => setConfig({ model: e.target.value || undefined })}
          />
        </>
      )}

      {node.type === 'branch' && (
        <>
          <label className={labelCls}>{t('builder.path')}</label>
          <input className={inputCls} value={node.config.path} onChange={(e) => setConfig({ path: e.target.value })} />
          <label className={labelCls}>{t('builder.op')}</label>
          <select className={inputCls} value={node.config.op} onChange={(e) => setConfig({ op: e.target.value })}>
            {['eq', 'neq', 'contains', 'gt', 'lt', 'exists'].map((op) => <option key={op} value={op}>{op}</option>)}
          </select>
          {node.config.op !== 'exists' && (
            <>
              <label className={labelCls}>{t('builder.value')}</label>
              <input
                className={inputCls}
                value={node.config.value === undefined ? '' : String(node.config.value)}
                onChange={(e) => {
                  const raw = e.target.value;
                  const num = Number(raw);
                  const value = raw === 'true' ? true : raw === 'false' ? false : raw !== '' && !Number.isNaN(num) ? num : raw;
                  setConfig({ value });
                }}
              />
            </>
          )}
        </>
      )}

      {node.type === 'notify' && (
        <>
          <label className={labelCls}>{t('builder.channel')}</label>
          <select className={inputCls} value={node.config.channel} onChange={(e) => setConfig({ channel: e.target.value })}>
            <option value="log">log</option>
            <option value="ticket_comment">ticket_comment</option>
          </select>
          <label className={labelCls}>{t('builder.message')}</label>
          <textarea
            className={`${inputCls} font-mono text-[11px]`}
            rows={3}
            value={node.config.message}
            onChange={(e) => setConfig({ message: e.target.value })}
          />
          {node.config.channel === 'ticket_comment' && (
            <>
              <label className={labelCls}>{t('builder.ticket_id_path')}</label>
              <input
                className={inputCls}
                value={node.config.ticketIdPath ?? ''}
                onChange={(e) => setConfig({ ticketIdPath: e.target.value || undefined })}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
