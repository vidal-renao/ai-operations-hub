import { getOrganizationBySlug } from '@/lib/db';
import { notFound } from 'next/navigation';

interface DashboardPageProps {
  params: Promise<{ tenantSlug: string }>;
}

export default async function DashboardPage({ params }: DashboardPageProps) {
  const { tenantSlug } = await params;
  const tenant = await getOrganizationBySlug(tenantSlug);
  if (!tenant) notFound();

  return (
    <div className="p-8">
      <h1 className="text-h2 font-bold text-ink">Dashboard</h1>
      <p className="text-hub-slate-600 mt-2 mb-8">
        {tenant.name} &mdash; {tenant.industry}
      </p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Active Modules" value={String(tenant.activeModules.length)} />
        <StatCard label="Plan" value={tenant.plan} />
        <StatCard label="Industry" value={tenant.industry} />
      </div>

      <p className="mt-10 text-small text-hub-slate-400">
        M3 (ITSM end-to-end) coming next. Menu above is dynamic — different per tenant.
      </p>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white rounded-lg border border-hub-slate-200 shadow-card p-5">
      <p className="text-small text-hub-slate-600 uppercase tracking-wide font-semibold">{label}</p>
      <p className="text-h2 font-bold text-ink mt-1 capitalize">{value}</p>
    </div>
  );
}
