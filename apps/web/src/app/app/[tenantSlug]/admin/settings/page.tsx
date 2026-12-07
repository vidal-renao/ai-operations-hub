import { notFound } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getOrganizationBySlug } from '@hub/db';
import { getSession } from '@/lib/auth';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export const dynamic = 'force-dynamic';

/** Read-only organisation profile. Editing arrives with T-0702. Gated by platform.admin. */
export default async function SettingsPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const session = getSession({ tenantSlug });
  if (!hasPermission(session.permissions, 'platform.admin')) {
    return (
      <div className="p-6 max-w-2xl">
        <div className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-6">
          <h1 className="text-h2 font-bold text-ink">No access</h1>
          <p className="text-hub-slate-600 mt-2">You do not have permission to view settings.</p>
        </div>
      </div>
    );
  }
  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) notFound();

  const rows: Array<[string, string]> = [
    ['Name', org.name],
    ['Identifier', org.slug],
    ['Industry', org.industry],
    ['Plan', org.plan],
    ['Status', org.status],
    ['Data region', org.region],
  ];

  return (
    <div className="p-6 max-w-3xl">
      <div className="mb-6">
        <h1 className="text-h2 font-bold text-ink">Settings</h1>
        <p className="text-hub-slate-600 mt-1">Organisation profile. Read-only for now.</p>
      </div>
      <dl className="rounded-lg border border-hub-slate-200 bg-white shadow-card divide-y divide-hub-slate-200">
        {rows.map(([k, v]) => (
          <div key={k} className="grid grid-cols-3 gap-4 px-5 py-3">
            <dt className="text-small text-hub-slate-600 uppercase tracking-wide">{k}</dt>
            <dd className="col-span-2 text-ink">{v}</dd>
          </div>
        ))}
        <div className="grid grid-cols-3 gap-4 px-5 py-3">
          <dt className="text-small text-hub-slate-600 uppercase tracking-wide">Active modules</dt>
          <dd className="col-span-2 text-ink">{org.activeModules.join(', ') || '—'}</dd>
        </div>
      </dl>
    </div>
  );
}
