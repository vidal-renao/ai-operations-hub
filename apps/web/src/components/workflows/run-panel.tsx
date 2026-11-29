'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';

interface Props {
  tenantSlug: string;
  workflowId: string;
  t: (key: string) => string;
}

interface StepView {
  nodeId: string;
  nodeType: string;
  name: string;
  status: 'ok' | 'error' | 'skipped';
  error?: string;
}

const SAMPLE_TRIGGER = JSON.stringify(
  {
    from: 'user@example.com',
    subject: 'VPN is down at the Basel office',
    body: 'Nobody can connect since 9:00. Error log attached.',
    attachmentText: 'ERR_TUNNEL_TIMEOUT gateway 10.0.0.1 unreachable',
  },
  null,
  2,
);

const STATUS_BADGE: Record<string, string> = {
  queued:    'bg-hub-slate-100 text-hub-slate-500',
  running:   'bg-blue-100 text-blue-700',
  succeeded: 'bg-green-100 text-green-700',
  failed:    'bg-red-100 text-red-700',
};

const STEP_ICON: Record<string, string> = { ok: '✓', error: '✗', skipped: '⊘' };
const STEP_COLOR: Record<string, string> = {
  ok: 'text-success',
  error: 'text-red-600',
  skipped: 'text-hub-slate-400',
};

export function RunPanel({ tenantSlug, workflowId, t }: Props) {
  const [triggerText, setTriggerText] = useState(SAMPLE_TRIGGER);
  const [triggerInvalid, setTriggerInvalid] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [enqueueError, setEnqueueError] = useState<string | null>(null);

  const runMutation = useMutation({
    ...trpc.workflow.run.mutationOptions(),
    onSuccess(run) { setActiveRunId(run.id); setEnqueueError(null); },
    onError(err) {
      setEnqueueError(err.data?.code === 'PRECONDITION_FAILED' ? t('runs.queue_unavailable') : t('runs.failure'));
    },
  });

  const runQuery = useQuery({
    ...trpc.workflow.getRun.queryOptions(
      { tenantSlug, runId: activeRunId ?? '' },
      { enabled: activeRunId !== null },
    ),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === 'queued' || status === 'running' ? 1500 : false;
    },
  });

  const runsQuery = useQuery(
    trpc.workflow.listRuns.queryOptions({ tenantSlug, workflowId }),
  );

  function handleRun(): void {
    let trigger: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(triggerText);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
      trigger = parsed as Record<string, unknown>;
      setTriggerInvalid(false);
    } catch {
      setTriggerInvalid(true);
      return;
    }
    runMutation.mutate({ tenantSlug, id: workflowId, trigger });
  }

  const run = runQuery.data;
  const steps: StepView[] = Array.isArray(run?.steps) ? (run.steps as StepView[]) : [];

  return (
    <div className="border border-hub-slate-200 rounded-lg p-4">
      <h2 className="text-small font-semibold text-ink mb-3">{t('runs.title')}</h2>

      <div className="flex gap-4 flex-wrap">
        {/* Trigger + run */}
        <div className="w-96">
          <label className="block text-small font-medium text-hub-slate-500 mb-1">
            {t('runs.trigger_payload')}
          </label>
          <textarea
            value={triggerText}
            onChange={(e) => setTriggerText(e.target.value)}
            rows={7}
            spellCheck={false}
            className={`w-full px-2 py-1.5 rounded-md border text-[11px] font-mono text-ink bg-white focus:outline-none focus:ring-1 focus:ring-primary ${
              triggerInvalid ? 'border-red-400' : 'border-hub-slate-200'
            }`}
          />
          <button
            onClick={handleRun}
            disabled={runMutation.isPending}
            className="mt-2 px-4 py-1.5 rounded-md bg-primary text-white text-small font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {runMutation.isPending ? '…' : t('runs.run_now')}
          </button>
          {enqueueError && (
            <p className="mt-2 text-small text-red-600" role="alert">{enqueueError}</p>
          )}
        </div>

        {/* Active run steps */}
        {run && (
          <div className="flex-1 min-w-64">
            <div className="flex items-center gap-2 mb-2">
              <span className={`px-2 py-0.5 rounded-full text-small ${STATUS_BADGE[run.status] ?? ''}`}>
                {t(`runs.status.${run.status}`)}
              </span>
              {run.error && <span className="text-small text-red-600">{t(run.error === 'workflow_run_stale' ? 'runs.stale_failure' : 'runs.failure')}</span>}
            </div>
            <p className="text-small font-medium text-hub-slate-500 mb-1">{t('runs.steps')}</p>
            <ol className="space-y-1">
              {steps.map((step, i) => (
                <li key={`${step.nodeId}-${i}`} className="flex items-center gap-2 text-small">
                  <span className={STEP_COLOR[step.status] ?? ''} aria-hidden>
                    {STEP_ICON[step.status] ?? '·'}
                  </span>
                  <span className="text-ink">{step.name}</span>
                  <span className="text-hub-slate-400 text-[11px]">({step.nodeType})</span>
                  {step.error && <span className="text-red-600 text-[11px] truncate">{t('runs.step_failure')}</span>}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>

      {/* Past runs */}
      <div className="mt-4 border-t border-hub-slate-200 pt-3">
        {runsQuery.data && runsQuery.data.length > 0 ? (
          <ul className="space-y-1">
            {runsQuery.data.slice(0, 8).map((r) => (
              <li key={r.id}>
                <button
                  onClick={() => setActiveRunId(r.id)}
                  className={`flex items-center gap-2 text-small w-full text-left px-2 py-1 rounded hover:bg-hub-slate-100 ${
                    r.id === activeRunId ? 'bg-hub-slate-100' : ''
                  }`}
                >
                  <span className={`px-1.5 py-0.5 rounded-full text-[11px] ${STATUS_BADGE[r.status] ?? ''}`}>
                    {t(`runs.status.${r.status}`)}
                  </span>
                  <span className="text-hub-slate-400 text-[11px]">
                    {new Date(r.createdAt).toLocaleString()}
                  </span>
                  <span className="text-hub-slate-400 text-[11px] font-mono truncate">{r.id.slice(0, 8)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-small text-hub-slate-400">{t('runs.empty')}</p>
        )}
      </div>
    </div>
  );
}
