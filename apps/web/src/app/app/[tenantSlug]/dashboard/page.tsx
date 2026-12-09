import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getSession } from '@/lib/auth';
import { getOrganizationBySlug, withTenant, getDashboardMetrics, getCrmPipelineMetrics, listAuditLog } from '@hub/db';
import { getPlatformText } from '@/lib/platform';
import { formatAmount, labelFor, relativeTime } from '@/lib/platform-text';
import { PageHeader, NoAccess, EMPTY_BOX } from '@/components/page';

interface DashboardPageProps {
  params: Promise<{ tenantSlug: string }>;
}

export const dynamic = 'force-dynamic';

function money(usd: number, locale: string): string {
  const digits = usd >= 0.01 || usd === 0 ? 2 : 4;
  return `$${usd.toLocaleString(locale === 'es' ? 'es-CH' : 'en-CH', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export default async function DashboardPage({ params }: DashboardPageProps): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  await requireTenantAccess(tenantSlug, 'platform.dashboard.view');
  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) notFound();
  const { t, messages, locale } = await getPlatformText();
  if (!hasPermission((await getSession({ tenantSlug }))?.permissions ?? [], 'platform.dashboard.view')) {
    return <NoAccess title={t('common.no_access')} body={t('dashboard.forbidden')} />;
  }

  const active = new Set(org.activeModules);
  const hasItsm = active.has('itsm');
  const hasAi = active.has('ai_agents') || active.has('automation');
  const hasWorkflows = active.has('automation');
  const hasCrm = active.has('crm');

  const [metrics, activity, crm] = await withTenant(org.id, async (db) => [
    await getDashboardMetrics(db, org.id),
    await listAuditLog(db, org.id, 8),
    hasCrm ? await getCrmPipelineMetrics(db, org.id) : null,
  ] as const);

  const wfDone = metrics.workflowSucceeded + metrics.workflowFailed;
  const wfSuccess = wfDone > 0 ? Math.round((metrics.workflowSucceeded / wfDone) * 100) : null;
  const base = `/app/${tenantSlug}`;

  return (
    <div className="p-6 max-w-5xl">
      <PageHeader
        title={org.name}
        subtitle={t('dashboard.subtitle', {
          industry: labelFor(messages, 'industry', org.industry),
          plan: labelFor(messages, 'plan', org.plan),
          count: org.activeModules.length,
        })}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {hasItsm && (
          <Widget
            label={t('dashboard.active_tickets')}
            value={String(metrics.activeTickets)}
            hint={t('dashboard.tickets_total', { count: metrics.totalTickets })}
            href={`${base}/itsm/tickets`}
            cta={t('dashboard.view_tickets')}
          />
        )}
        {crm !== null && (
          <>
            <Widget
              label={t('dashboard.open_pipeline')}
              value={String(crm.openDeals)}
              hint={crm.openAmountByCurrency.length === 0
                ? t('dashboard.no_open_deals')
                : crm.openAmountByCurrency.map((c) => `${c.currency} ${formatAmount(c.amount, locale)}`).join(' · ')}
              href={`${base}/crm/deals`}
              cta={t('dashboard.view_deals')}
            />
            <Widget
              label={t('dashboard.deals_won')}
              value={String(crm.wonDeals)}
              hint={t('dashboard.accounts_contacts', { accounts: crm.accounts, contacts: crm.contacts })}
              href={`${base}/crm/accounts`}
              cta={t('dashboard.view_accounts')}
            />
          </>
        )}
        {hasAi && (
          <Widget
            label={t('dashboard.ai_spend')}
            value={money(metrics.aiSpendMonthUsd, locale)}
            hint={t('dashboard.ai_calls', { count: metrics.aiCallsMonth })}
            href={`${base}/ai/copilot`}
            cta={t('dashboard.open_copilot')}
          />
        )}
        {hasWorkflows && (
          <Widget
            label={t('dashboard.workflow_success')}
            value={wfSuccess === null ? t('common.none') : `${wfSuccess}%`}
            hint={t('dashboard.workflow_runs', { runs: metrics.workflowTotal, failed: metrics.workflowFailed })}
            href={`${base}/ai/workflows`}
            cta={t('dashboard.view_workflows')}
          />
        )}
      </div>

      <section className="mt-10" aria-labelledby="activity-h">
        <div className="flex items-center justify-between mb-3">
          <h2 id="activity-h" className="text-body font-semibold text-ink uppercase tracking-wide">{t('dashboard.recent_activity')}</h2>
          <Link href={`${base}/admin/audit`} className="text-small text-primary hover:underline">
            {t('dashboard.full_audit')} <span aria-hidden="true">→</span>
          </Link>
        </div>
        {activity.length === 0 ? (
          <p className={EMPTY_BOX}>{t('dashboard.nothing_yet')}</p>
        ) : (
          <ul className="rounded-lg border border-hub-slate-200 bg-white shadow-card divide-y divide-hub-slate-200">
            {activity.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-3 text-body">
                <span className="font-mono text-small text-ink">{e.action}</span>
                <span className="text-hub-slate-400 text-small">{e.entityType}</span>
                <span className="ml-auto text-hub-slate-400 text-small whitespace-nowrap">
                  {relativeTime(e.createdAt, locale)}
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
        {cta} <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
