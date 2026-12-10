import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getOrganizationBySlug, withTenant, getDashboardMetrics, getCrmPipelineMetrics, getHotelDashboardMetrics, listAuditLog } from '@hub/db';
import { getPlatformText } from '@/lib/platform';
import { formatAmount, labelFor, relativeTime } from '@/lib/platform-text';
import { PageHeader, EMPTY_BOX } from '@/components/page';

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
  const session = await requireTenantAccess(tenantSlug, 'platform.dashboard.view');
  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) notFound();
  const { t, messages, locale } = await getPlatformText();

  const active = new Set(org.activeModules);
  const hasItsm = active.has('itsm');
  const hasAi = active.has('ai_agents') || active.has('automation');
  const hasWorkflows = active.has('automation');
  const hasCrm = active.has('crm');
  const hasHotel = active.has('hotel') && hasPermission(session.permissions, 'crm.record.view');
  const canViewAudit = hasPermission(session.permissions, 'platform.audit.view');

  const [metrics, activity, crm, hotel] = await withTenant(org.id, (db) => Promise.all([
    getDashboardMetrics(db, org.id),
    listAuditLog(db, org.id, 8),
    hasCrm ? getCrmPipelineMetrics(db, org.id) : null,
    hasHotel ? getHotelDashboardMetrics(db, org.id) : null,
  ] as const));

  const wfDone = metrics.workflowSucceeded + metrics.workflowFailed;
  const wfSuccess = wfDone > 0 ? Math.round((metrics.workflowSucceeded / wfDone) * 100) : null;
  const base = `/app/${tenantSlug}`;
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const recentActivity = (
    <section className="mt-8" aria-labelledby="activity-h">
      <div className="flex items-center justify-between mb-3">
        <h2 id="activity-h" className="text-body font-semibold text-ink">{t('dashboard.recent_activity')}</h2>
        {canViewAudit && (
          <Link href={`${base}/admin/audit`} className="text-small text-primary hover:underline">
            {t('dashboard.full_audit')} <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>
      {activity.length === 0 ? (
        <p className={EMPTY_BOX}>{t(hotel ? 'dashboard.hotel.no_activity' : 'dashboard.nothing_yet')}</p>
      ) : (
        <ul className="rounded-lg border border-hub-slate-200 bg-white shadow-card divide-y divide-hub-slate-200">
          {activity.map((event) => {
            const hotelLabel = event.action.startsWith('hotel.')
              ? t(`dashboard.hotel.activity.${event.action.slice('hotel.'.length).replaceAll('.', '_')}`)
              : '';
            return (
              <li key={event.id} className="flex items-center gap-3 px-4 py-3 text-body">
                <span className="text-ink">{hotelLabel || event.action}</span>
                {!hotelLabel && <span className="text-hub-slate-600 text-small">{event.entityType}</span>}
                <time dateTime={event.createdAt.toISOString()} className="ml-auto text-hub-slate-600 text-small whitespace-nowrap">
                  {relativeTime(event.createdAt, locale)}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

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

      {hotel && (
        <>
          <section aria-labelledby="hotel-dashboard-h">
            <h2 id="hotel-dashboard-h" className="text-subhead font-semibold text-ink mb-3">{t('dashboard.hotel.title')}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Widget label={t('dashboard.hotel.requests')} value={String(hotel.requests)} href={`${base}/hotel/reservations`} cta={t('dashboard.hotel.view_reservations')} />
              <Widget label={t('dashboard.hotel.pending')} value={String(hotel.pending)} href={`${base}/hotel/reservations`} cta={t('dashboard.hotel.view_reservations')} />
              <Widget label={t('dashboard.hotel.confirmed')} value={String(hotel.confirmed)} href={`${base}/hotel/reservations`} cta={t('dashboard.hotel.view_reservations')} />
              <Widget label={t('dashboard.hotel.rooms')} value={String(hotel.rooms)} href={`${base}/hotel/rooms`} cta={t('dashboard.hotel.view_rooms')} />
            </div>
            <h3 className="text-body font-semibold text-ink mt-8 mb-3">{t('dashboard.hotel.arrivals')}</h3>
            {hotel.arrivals.length === 0 ? (
              <p className={EMPTY_BOX}>{t('dashboard.hotel.no_arrivals')}</p>
            ) : (
              <ul className="rounded-lg border border-hub-slate-200 bg-white shadow-card divide-y divide-hub-slate-200">
                {hotel.arrivals.map((stay) => (
                  <li key={stay.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-body">
                    <Link href={`${base}/hotel/reservations/${stay.id}`} className="text-primary font-semibold hover:underline">{stay.title}</Link>
                    <span className="text-hub-slate-600 text-small">
                      {dates.formatRange(new Date(`${stay.checkIn}T00:00:00Z`), new Date(`${stay.checkOut}T00:00:00Z`))}
                    </span>
                    <span className="ml-auto text-hub-slate-600 text-small">{t(`dashboard.hotel.status.${stay.status}`)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {recentActivity}
        </>
      )}

      <div className={hotel ? 'mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3' : 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3'}>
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

      {!hotel && recentActivity}
    </div>
  );
}

function Widget({
  label, value, hint, href, cta,
}: { label: string; value: string; hint?: string; href: string; cta: string }): React.ReactElement {
  return (
    <div className="bg-white rounded-lg border border-hub-slate-200 shadow-card p-5 flex flex-col">
      <p className="text-small text-hub-slate-600 uppercase tracking-wide font-semibold">{label}</p>
      <p className="text-display font-bold text-ink mt-1 leading-none tabular">{value}</p>
      {hint && <p className="text-small text-hub-slate-400 mt-1">{hint}</p>}
      <Link href={href} className="text-small text-primary hover:underline mt-4">
        {cta} <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
