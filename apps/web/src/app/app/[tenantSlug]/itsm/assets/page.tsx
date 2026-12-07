import { notFound } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getOrganizationBySlug, listAssets, withTenant } from '@hub/db';
import { getSession } from '@/lib/auth';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export const dynamic = 'force-dynamic';

/** Read-only asset inventory of the tenant (ITSM). Gated by itsm.asset.manage. */
export default async function AssetsPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const session = getSession({ tenantSlug });
  if (!hasPermission(session.permissions, 'itsm.asset.manage')) {
    return (
      <div className="p-6 max-w-2xl">
        <div className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-6">
          <h1 className="text-h2 font-bold text-ink">No access</h1>
          <p className="text-hub-slate-600 mt-2">You do not have permission to view assets.</p>
        </div>
      </div>
    );
  }
  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) notFound();
  const assets = await withTenant(org.id, (db) => listAssets(db, org.id));

  return (
    <div className="p-6 max-w-5xl">
      <div className="mb-6">
        <h1 className="text-h2 font-bold text-ink">Assets</h1>
        <p className="text-hub-slate-600 mt-1">Equipment and licences tracked for {org.name}. Read-only for now.</p>
      </div>
      {assets.length === 0 ? (
        <p className="text-hub-slate-600 py-16 text-center rounded-lg border border-hub-slate-200 bg-white">No assets registered yet.</p>
      ) : (
        <div className="rounded-lg border border-hub-slate-200 overflow-x-auto shadow-card">
          <table className="w-full text-body">
            <caption className="sr-only">Assets of {org.name}</caption>
            <thead className="bg-hub-slate-100 text-hub-slate-600 text-small uppercase tracking-wide">
              <tr>
                <th scope="col" className="px-4 py-3 text-left">Name</th>
                <th scope="col" className="px-4 py-3 text-left">Type</th>
                <th scope="col" className="px-4 py-3 text-left">Serial</th>
                <th scope="col" className="px-4 py-3 text-left">Status</th>
                <th scope="col" className="px-4 py-3 text-left">Assigned to</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hub-slate-200">
              {assets.map((a) => (
                <tr key={a.id}>
                  <th scope="row" className="px-4 py-3 text-left font-normal text-ink">{a.name}</th>
                  <td className="px-4 py-3 text-hub-slate-600 capitalize">{a.type}</td>
                  <td className="px-4 py-3 text-hub-slate-600 font-mono text-small">{a.serialNumber ?? '—'}</td>
                  <td className="px-4 py-3 text-hub-slate-600 capitalize">{a.status}</td>
                  <td className="px-4 py-3 text-hub-slate-600">{a.assignedTo ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
