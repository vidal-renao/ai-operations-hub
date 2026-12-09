import { notFound } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getOrganizationBySlug, listTenantMembers, listTenantRoles, withTenant } from '@hub/db';
import { getSession } from '@/lib/auth';
import { getPlatformText } from '@/lib/platform';
import { EMPTY_BOX, NoAccess, PageHeader, TABLE_HEAD, TABLE_WRAP, TH_CELL } from '@/components/page';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export const dynamic = 'force-dynamic';

/** Read-only members and roles of the tenant (T-0701, first step). Gated by platform.users.manage. */
export default async function UsersAndRolesPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const { t } = await getPlatformText();
  const session = await getSession({ tenantSlug });
  if (!hasPermission(session?.permissions ?? [], 'platform.users.manage')) {
    return <NoAccess title={t('common.no_access')} body={t('users.forbidden')} />;
  }

  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) notFound();

  const [members, roles] = await withTenant(org.id, async (db) => [
    await listTenantMembers(db, org.id),
    await listTenantRoles(db, org.id),
  ] as const);

  return (
    <div className="p-6 max-w-5xl">
      <PageHeader title={t('users.title')} subtitle={`${t('users.subtitle', { org: org.name })} ${t('common.read_only')}`} />

      <section aria-labelledby="members-h">
        <h2 id="members-h" className="text-body font-semibold text-ink uppercase tracking-wide mb-3">{t('users.members')}</h2>
        {members.length === 0 ? (
          <p className={EMPTY_BOX}>{t('users.no_members')}</p>
        ) : (
          <div className={TABLE_WRAP}>
            <table className="w-full text-body">
              <caption className="sr-only">{t('users.members_caption', { org: org.name })}</caption>
              <thead className={TABLE_HEAD}>
                <tr>
                  <th scope="col" className={TH_CELL}>{t('users.name')}</th>
                  <th scope="col" className={TH_CELL}>{t('users.email')}</th>
                  <th scope="col" className={TH_CELL}>{t('users.role')}</th>
                  <th scope="col" className={TH_CELL}>{t('users.status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {members.map((m) => (
                  <tr key={m.membershipId}>
                    <th scope="row" className="px-4 py-3 text-left font-normal text-ink">{m.name ?? t('common.none')}</th>
                    <td className="px-4 py-3 text-hub-slate-600 break-all">{m.email}</td>
                    <td className="px-4 py-3 text-hub-slate-600">{m.roleName ?? t('users.no_role')}</td>
                    <td className="px-4 py-3 text-hub-slate-600">{t(`users.status_${m.status}`) || m.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="roles-h" className="mt-10">
        <h2 id="roles-h" className="text-body font-semibold text-ink uppercase tracking-wide mb-3">{t('users.roles')}</h2>
        {roles.length === 0 ? (
          <p className={EMPTY_BOX}>{t('users.no_roles')}</p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {roles.map((r) => {
              const all = r.permissions.includes('*');
              return (
                <li key={r.id} className="bg-white rounded-lg border border-hub-slate-200 shadow-card p-5">
                  <p className="text-ink font-semibold">{r.name}</p>
                  <p className="text-small text-hub-slate-600 mt-1">
                    {all ? t('users.all_permissions') : t('users.permissions_count', { count: r.permissions.length })}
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
