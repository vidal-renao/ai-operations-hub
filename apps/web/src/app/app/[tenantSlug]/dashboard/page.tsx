import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug, withTenant, getDashboardMetrics, listAuditLog } from '@hub/db';
import { requireTenantPermission } from '@/lib/authorization';
import { getRequestLocale, getTranslations } from '@/lib/i18n';

interface DashboardPageProps {
  params: Promise<{ tenantSlug: string }>;
}

function money(usd: number): string {
  return usd >= 0.01 || usd === 0
    ? `$${usd.toFixed(2)}`
    : `$${usd.toFixed(4)}`;
}

function relTime(d: Date, locale: string): string {
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (s < 60) return relative.format(-s, 'second');
  if (s < 3600) return relative.format(-Math.floor(s / 60), 'minute');
  if (s < 86400) return relative.format(-Math.floor(s / 3600), 'hour');
  return relative.format(-Math.floor(s / 86400), 'day');
}

export default async function DashboardPage({ params }: DashboardPageProps): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  await requireTenantPermission(tenantSlug, 'platform.dashboard.view');
  const [org, t, locale] = await Promise.all([
    getOrganizationBySlug(tenantSlug),
    getTranslations('dashboard'),
    getRequestLocale(),
  ]);
  if (!org) notFound();

  const active = new Set(org.activeModules);
  const hasItsm = active.has('itsm');
  const hasAi = active.has('ai_agents') || active.has('automation');
  const hasWorkflows = active.has('automation');

  const [metrics, activity] = await withTenant(org.id, async (db) => [
    await getDashboardMetrics(db),
    await listAuditLog(db, 8),
  ] as const);

  const wfDone = metrics.workflowSucceeded + metrics.workflowFailed;
  const wfSuccess = wfDone > 0 ? Math.round((metrics.workflowSucceeded / wfDone) * 100) : null;

  const base = `/app/${tenantSlug}`;

  return (
    <div className="p-6 max-w-5xl">
      <header className="mb-6">
        <h1 className="text-h2 font-bold text-ink">{org.name}</h1>
        <p className="text-hub-slate-600 mt-1 capitalize">
          {t('summary')
            .replace('{industry}', org.industry)
            .replace('{plan}', org.plan)
            .replace('{count}', String(org.activeModules.length))}
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {hasItsm && (
          <Widget
            label={t('tickets.label')}
            value={String(metrics.activeTickets)}
            hint={t('tickets.hint').replace('{count}', String(metrics.totalTickets))}
            href={`${base}/itsm/tickets`}
            cta={t('tickets.cta')}
          />
        )}
        {hasAi && (
          <Widget
            label={t('ai.label')}
            value={money(metrics.aiSpendMonthUsd)}
            hint={t('ai.hint').replace('{count}', String(metrics.aiCallsMonth))}
            href={`${base}/ai/copilot`}
            cta={t('ai.cta')}
          />
        )}
        {hasWorkflows && (
          <Widget
            label={t('workflows.label')}
            value={wfSuccess === null ? '—' : `${wfSuccess}%`}
            hint={t('workflows.hint')
              .replace('{total}', String(metrics.workflowTotal))
              .replace('{failed}', String(metrics.workflowFailed))}
            href={`${base}/ai/workflows`}
            cta={t('workflows.cta')}
          />
        )}
      </div>

      <section className="mt-10">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-body font-semibold text-ink uppercase tracking-wide">{t('activity.title')}</h2>
          <Link href={`${base}/admin/audit`} className="text-small text-primary hover:underline">
            {t('activity.audit')} →
          </Link>
        </div>
        {activity.length === 0 ? (
          <p className="text-hub-slate-600 py-10 text-center rounded-lg border border-hub-slate-200 bg-white">
            {t('activity.empty')}
          </p>
        ) : (
          <ul className="rounded-lg border border-hub-slate-200 bg-white shadow-card divide-y divide-hub-slate-200">
            {activity.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-3 text-body">
                <span className="font-mono text-small text-ink">{e.action}</span>
                <span className="text-hub-slate-400 text-small">{e.entityType}</span>
                <span className="ml-auto text-hub-slate-400 text-small whitespace-nowrap">
                  {relTime(e.createdAt, locale)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Widget({
  label, value, hint, href, cta,
}: { label: string; value: string; hint: string; href: string; cta: string }): React.ReactElement {
  return (
    <div className="bg-white rounded-lg border border-hub-slate-200 shadow-card p-5 flex flex-col">
      <p className="text-small text-hub-slate-600 uppercase tracking-wide font-semibold">{label}</p>
      <p className="text-display font-bold text-ink mt-1 leading-none tabular">{value}</p>
      <p className="text-small text-hub-slate-400 mt-1">{hint}</p>
      <Link href={href} className="text-small text-primary hover:underline mt-4">
        {cta} →
      </Link>
    </div>
  );
}
