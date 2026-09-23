import { getTenantAiObservability, withTenant } from '@hub/db';
import { requireTenantPermission } from '@/lib/authorization';
import { getTranslations } from '@/lib/i18n';

interface Props { params: Promise<{ tenantSlug: string }> }

function money(value: number): string {
  return value >= 0.01 || value === 0 ? '$' + value.toFixed(2) : '$' + value.toFixed(4);
}

export default async function ObservabilityPage({ params }: Props) {
  const { tenantSlug } = await params;
  const [session, t] = await Promise.all([
    requireTenantPermission(tenantSlug, 'platform.audit.view'),
    getTranslations('admin.observability'),
  ]);
  const tenantId = session.tenantId!;
  const data = await withTenant(tenantId, (db) => getTenantAiObservability(db, tenantId));
  const maxCost = Math.max(...data.days.map((day) => day.costUsd), 0.000001);

  return (
    <div className="p-6 max-w-6xl space-y-8">
      <header><h1 className="text-h2 font-bold text-ink">{t('title')}</h1><p className="mt-1 text-hub-slate-600">{t('subtitle')}</p></header>
      <section className="grid gap-4 sm:grid-cols-3">
        <Metric label={t('calls')} value={data.totals.calls.toLocaleString()} />
        <Metric label={t('tokens')} value={data.totals.tokens.toLocaleString()} />
        <Metric label={t('cost')} value={money(data.totals.costUsd)} />
      </section>
      <section className="rounded-xl border border-hub-slate-200 bg-white p-5 shadow-card">
        <h2 className="text-subhead font-semibold text-ink">{t('daily')}</h2><p className="text-small text-hub-slate-500">{t('daily_hint')}</p>
        <div className="mt-6 flex h-44 items-end gap-1 overflow-hidden" aria-label="Daily AI cost chart">
          {data.days.map((day) => {
            const height = day.costUsd === 0 ? 2 : Math.max(4, Math.round((day.costUsd / maxCost) * 100));
            return <div key={day.day} className="group relative flex min-w-0 flex-1 items-end" title={day.day + ': ' + money(day.costUsd) + ' · ' + day.calls + ' calls'}><div className="w-full rounded-t bg-primary/70" style={{ height: height + '%' }} /></div>;
          })}
        </div>
        <div className="mt-2 flex justify-between text-small text-hub-slate-400"><span>{data.days[0]?.day}</span><span>{data.days.at(-1)?.day}</span></div>
      </section>
      <section className="rounded-xl border border-hub-slate-200 bg-white shadow-card overflow-x-auto">
        <div className="p-5"><h2 className="text-subhead font-semibold text-ink">{t('models')}</h2><p className="text-small text-hub-slate-500">{t('models_hint')}</p></div>
        <table className="min-w-full text-body"><thead className="bg-hub-slate-100 text-left text-small uppercase tracking-wide text-hub-slate-600"><tr><th className="p-3">{t('model')}</th><th className="p-3">{t('calls')}</th><th className="p-3">{t('tokens')}</th><th className="p-3">{t('cost')}</th></tr></thead>
          <tbody className="divide-y divide-hub-slate-200">
            {data.models.length === 0 ? <tr><td colSpan={4} className="p-8 text-center text-hub-slate-500">{t('no_usage')}</td></tr> : data.models.map((model) => <tr key={model.model}><td className="p-3 font-mono text-small text-ink">{model.model}</td><td className="p-3 tabular">{model.calls.toLocaleString()}</td><td className="p-3 tabular">{model.tokens.toLocaleString()}</td><td className="p-3 tabular">{money(model.costUsd)}</td></tr>)}
          </tbody></table>
      </section>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl border border-hub-slate-200 bg-white p-5 shadow-card"><p className="text-small font-semibold uppercase tracking-wide text-hub-slate-500">{label}</p><p className="mt-2 text-h2 font-bold tabular text-ink">{value}</p></div>;
}
