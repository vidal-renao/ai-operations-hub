import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug, withTenant, getDashboardMetrics, getCrmPipelineMetrics, listAuditLog } from '@hub/db';

interface DashboardPageProps {
  params: Promise<{ tenantSlug: string }>;
}

function money(usd: number): string {
  return usd >= 0.01 || usd === 0
    ? `$${usd.toFixed(2)}`
    : `$${usd.toFixed(4)}`;
}

function relTime(d: Date): string {
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export default async function DashboardPage({ params }: DashboardPageProps): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) notFound();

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
      <header className="mb-6">
        <h1 className="text-h2 font-bold text-ink">{org.name}</h1>
        <p className="text-hub-slate-600 mt-1 capitalize">
          {org.industry} · {org.plan} plan · {org.activeModules.length} modules active
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {hasItsm && (
          <Widget
            label="Active tickets"
            value={String(metrics.activeTickets)}
            hint={`${metrics.totalTickets} total`}
            href={`${base}/itsm/tickets`}
            cta="View tickets"
          />
        )}
        {crm !== null && (
          <>
            <Widget
              label="Open pipeline"
              value={String(crm.openDeals)}
              hint={crm.openAmountByCurrency.length === 0
                ? 'no open deals'
                : crm.openAmountByCurrency.map((c) => `${c.currency} ${Math.round(c.amount).toLocaleString('en-CH')}`).join(' · ')}
              href={`${base}/crm/deals`}
              cta="View deals"
            />
            <Widget
              label="Deals won"
              value={String(crm.wonDeals)}
              hint={`${crm.accounts} accounts · ${crm.contacts} contacts`}
              href={`${base}/crm/accounts`}
              cta="View accounts"
            />
          </>
        )}
        {hasAi && (
          <Widget
            label="AI spend · this month"
            value={money(metrics.aiSpendMonthUsd)}
            hint={`${metrics.aiCallsMonth} calls`}
            href={`${base}/ai/copilot`}
            cta="Open Copilot"
          />
        )}
        {hasWorkflows && (
          <Widget
            label="Workflow success"
            value={wfSuccess === null ? '—' : `${wfSuccess}%`}
            hint={`${metrics.workflowTotal} runs · ${metrics.workflowFailed} failed`}
            href={`${base}/ai/workflows`}
            cta="View workflows"
          />
        )}
      </div>

      <section className="mt-10">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-body font-semibold text-ink uppercase tracking-wide">Recent activity</h2>
          <Link href={`${base}/admin/audit`} className="text-small text-primary hover:underline">
            Full audit log →
          </Link>
        </div>
        {activity.length === 0 ? (
          <p className="text-hub-slate-600 py-10 text-center rounded-lg border border-hub-slate-200 bg-white">
            Nothing has happened yet. Create a ticket or run a workflow to see it here.
          </p>
        ) : (
          <ul className="rounded-lg border border-hub-slate-200 bg-white shadow-card divide-y divide-hub-slate-200">
            {activity.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-3 text-body">
                <span className="font-mono text-small text-ink">{e.action}</span>
                <span className="text-hub-slate-400 text-small">{e.entityType}</span>
                <span className="ml-auto text-hub-slate-400 text-small whitespace-nowrap">
                  {relTime(e.createdAt)}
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
