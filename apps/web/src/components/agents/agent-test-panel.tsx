'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';

interface Props {
  tenantSlug: string;
  agentId:    string;
  messages:   Record<string, unknown>;
}

function money(usd: number): string {
  return usd >= 0.01 || usd === 0 ? `$${usd.toFixed(2)}` : `$${usd.toFixed(4)}`;
}

export function AgentTestPanel({ tenantSlug, agentId, messages }: Props): React.ReactElement {
  const t = (k: string): string => msg(messages, k);
  const [input, setInput] = useState('');

  const statsQuery = useQuery(trpc.agent.stats.queryOptions({ tenantSlug, id: agentId }));
  const runsQuery = useQuery(trpc.agent.listRuns.queryOptions({ tenantSlug, id: agentId, limit: 8 }));

  const testM = useMutation({
    ...trpc.agent.test.mutationOptions(),
    onSuccess: () => { void statsQuery.refetch(); void runsQuery.refetch(); },
  });

  const result = testM.data;
  const stats = statsQuery.data;
  const successRate = stats && stats.runs > 0 ? Math.round((stats.succeeded / stats.runs) * 100) : null;

  return (
    <div className="space-y-6">
      {/* Analytics */}
      <section className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        <Stat label={t('analytics.runs')} value={stats ? String(stats.runs) : '—'} />
        <Stat label={t('analytics.success')} value={successRate === null ? '—' : `${successRate}%`} />
        <Stat label={t('analytics.spend')} value={stats ? money(stats.totalCostUsd) : '—'} />
        <Stat label={t('analytics.tokens')} value={stats ? String(stats.totalTokens) : '—'} />
      </section>

      {/* Test panel */}
      <section className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-5">
        <h2 className="text-subhead font-semibold text-ink mb-3">{t('test.title')}</h2>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={3}
          maxLength={4000}
          placeholder={t('test.input_ph')}
          className="w-full px-3 py-2 rounded-md border border-hub-slate-200 text-body text-ink bg-white focus:outline-none focus:ring-1 focus:ring-ai"
        />
        <button
          onClick={() => testM.mutate({ tenantSlug, id: agentId, input: input.trim() })}
          disabled={testM.isPending || input.trim().length === 0}
          className="mt-3 rounded-md bg-ai-strong px-5 py-2 text-white text-body font-semibold hover:opacity-90 disabled:opacity-50"
        >
          {testM.isPending ? t('test.running') : t('test.run')}
        </button>

        {testM.isError && (
          <p className="mt-3 text-small text-red-700" role="alert">
            {testM.error.data?.code === 'TOO_MANY_REQUESTS' ? t('test.rate_limited') : t('test.error')}
          </p>
        )}

        {result ? (
          <div className="mt-4 border-t border-hub-slate-200 pt-4">
            <p className="text-small font-semibold text-hub-slate-600 mb-1">{t('test.output')}</p>
            <p className="text-body text-ink whitespace-pre-wrap">{result.output}</p>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-small text-hub-slate-600">
              <span>{t('test.tools_used')}: {result.allowedTools.length > 0
                ? result.allowedTools.map((x) => <code key={x} className="font-mono text-hub-slate-600">{x} </code>)
                : t('test.no_tools')}</span>
              <span className="tabular">{t('test.tokens')}: {result.usage.totalTokens}</span>
              <span className="tabular">{t('test.cost')}: {money(result.usage.estimatedCostUsd)}</span>
            </div>
          </div>
        ) : (
          !testM.isPending && <p className="mt-4 text-small text-hub-slate-600">{t('test.empty')}</p>
        )}
      </section>

      {/* Recent runs */}
      <section>
        <h2 className="text-body font-semibold text-ink uppercase tracking-wide mb-3">{t('runs.title')}</h2>
        {runsQuery.data && runsQuery.data.length > 0 ? (
          <ul className="rounded-lg border border-hub-slate-200 bg-white shadow-card divide-y divide-hub-slate-200">
            {runsQuery.data.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3 text-body">
                <span className={`px-2 py-0.5 rounded-full text-small ${r.status === 'succeeded' ? 'bg-primary-bg text-primary' : 'bg-red-100 text-red-700'}`}>
                  {r.status === 'succeeded' ? t('runs.succeeded') : t('runs.failed')}
                </span>
                <span className="text-hub-slate-600 truncate flex-1">{r.input}</span>
                <span className="text-hub-slate-600 text-small whitespace-nowrap tabular">
                  {new Date(r.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-small text-hub-slate-600">{t('runs.empty')}</p>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div className="bg-white rounded-lg border border-hub-slate-200 shadow-card p-4">
      <p className="text-small text-hub-slate-600 uppercase tracking-wide font-semibold">{label}</p>
      <p className="text-h2 font-bold text-ink mt-1 tabular">{value}</p>
    </div>
  );
}
