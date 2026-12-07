import { notFound } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getOrganizationBySlug, listTenantMembers, listTenantRoles, withTenant } from '@hub/db';
import { getSession } from '@/lib/auth';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export const dynamic = 'force-dynamic';

/** Read-only members and roles of the tenant (T-0701, first step). Gated by platform.users.manage. */
export default async function UsersAndRolesPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const session = getSession({ tenantSlug });
  if (!hasPermission(session.permissions, 'platform.users.manage')) {
    return (
      <div className="p-6 max-w-2xl">
        <div className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-6">
          <h1 className="text-h2 font-bold text-ink">No access</h1>
          <p className="text-hub-slate-600 mt-2">You do not have permission to view users and roles.</p>
        </div>
      </div>
    );
  }

  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) notFound();

  const [members, roles] = await withTenant(org.id, async (db) => [
    await listTenantMembers(db, org.id),
    await listTenantRoles(db, org.id),
  ] as const);

  return (
    <div className="p-6 max-w-5xl">
      <div className="mb-6">
        <h1 className="text-h2 font-bold text-ink">Users &amp; Roles</h1>
        <p className="text-hub-slate-600 mt-1">Members of {org.name} and their roles. Read-only for now.</p>
      </div>

      <section aria-labelledby="members-h">
        <h2 id="members-h" className="text-body font-semibold text-ink uppercase tracking-wide mb-3">Members</h2>
        {members.length === 0 ? (
          <p className="text-hub-slate-600 py-10 text-center rounded-lg border border-hub-slate-200 bg-white">No members yet.</p>
        ) : (
          <div className="rounded-lg border border-hub-slate-200 overflow-x-auto shadow-card">
            <table className="w-full text-body">
              <caption className="sr-only">Members of {org.name}</caption>
              <thead className="bg-hub-slate-100 text-hub-slate-600 text-small uppercase tracking-wide">
                <tr>
                  <th scope="col" className="px-4 py-3 text-left">Name</th>
                  <th scope="col" className="px-4 py-3 text-left">Email</th>
                  <th scope="col" className="px-4 py-3 text-left">Role</th>
                  <th scope="col" className="px-4 py-3 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {members.map((m) => (
                  <tr key={m.membershipId}>
                    <th scope="row" className="px-4 py-3 text-left font-normal text-ink">{m.name ?? '—'}</th>
                    <td className="px-4 py-3 text-hub-slate-600 break-all">{m.email}</td>
                    <td className="px-4 py-3 text-hub-slate-600">{m.roleName ?? 'No role'}</td>
                    <td className="px-4 py-3 text-hub-slate-600 capitalize">{m.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="roles-h" className="mt-10">
        <h2 id="roles-h" className="text-body font-semibold text-ink uppercase tracking-wide mb-3">Roles</h2>
        {roles.length === 0 ? (
          <p className="text-hub-slate-600 py-10 text-center rounded-lg border border-hub-slate-200 bg-white">No roles defined.</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {roles.map((r) => {
              const all = r.permissions.includes('*');
              return (
                <li key={r.id} className="bg-white rounded-lg border border-hub-slate-200 shadow-card p-5">
                  <p className="text-ink font-semibold">{r.name}</p>
                  <p className="text-small text-hub-slate-600 mt-1">
                    {all ? 'All permissions' : `${r.permissions.length} permissions`}
                  </p>
                  {!all && r.permissions.length > 0 && (
                    <p className="text-small text-hub-slate-400 mt-2 font-mono break-words">{r.permissions.join(' · ')}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
