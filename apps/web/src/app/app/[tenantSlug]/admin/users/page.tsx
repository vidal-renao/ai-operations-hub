import { notFound } from 'next/navigation';
import { hasPermission, hubConfig } from '@hub/core';
import { getOrganizationBySlug, listInvitations, listRolesWithUsage, listTenantMembers, listTenantRoles, permissionsCover, withTenant } from '@hub/db';
import { getSession } from '@/lib/auth';
import { getPlatformText } from '@/lib/platform';
import { TrpcProvider } from '@/lib/trpc/provider';
import { RolesEditor, type RoleCard } from '@/components/admin/roles-editor';
import { InviteForm } from '@/components/admin/invite-form';
import { MemberActions } from '@/components/admin/member-actions';
import { RevokeInvitationButton } from '@/components/admin/revoke-invitation-button';
import { EMPTY_BOX, NoAccess, PageHeader, TABLE_HEAD, TABLE_WRAP, TH_CELL } from '@/components/page';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export const dynamic = 'force-dynamic';

/** Members, invitations and roles of the tenant (T-0701). Gated by platform.users.manage; the router re-checks every action. */
export default async function UsersAndRolesPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const { t, messages, locale } = await getPlatformText();
  const session = await getSession({ tenantSlug });
  if (!hasPermission(session.permissions, 'platform.users.manage')) {
    return <NoAccess title={t('common.no_access')} body={t('users.forbidden')} />;
  }

  const org = await getOrganizationBySlug(tenantSlug);
  if (!org) notFound();

  const [members, roles, invitations, rolesUsage] = await withTenant(org.id, async (db) => [
    await listTenantMembers(db, org.id),
    await listTenantRoles(db, org.id),
    await listInvitations(db, org.id),
    await listRolesWithUsage(db, org.id),
  ] as const);
  // What the actor may grant: catalog keys and `domain.*` wildcards covered by their own permissions (the backend re-checks).
  const catalog = hubConfig.rbac.permissions.map((p) => p.key);
  const domains = [...new Set(catalog.map((k) => k.split('.')[0] ?? k))];
  const grantable = [...catalog, ...domains.map((d) => `${d}.*`)].filter((k) => permissionsCover(session.permissions, [k]));
  const roleCards: RoleCard[] = rolesUsage.map((r) => {
    const protectedRole = r.permissions.includes('*');
    return { ...r, protectedRole, editable: !protectedRole && permissionsCover(session.permissions, r.permissions) };
  });
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Zurich' });

  return (
    <TrpcProvider>
    <div className="p-6 max-w-5xl">
      <PageHeader title={t('users.title')} subtitle={t('users.subtitle_manage', { org: org.name })} />

      <section aria-labelledby="members-h">
        <h2 id="members-h" className="text-body font-semibold text-ink uppercase tracking-wide mb-3">{t('users.members')}</h2>
        {members.length === 0 ? (
          <p className={EMPTY_BOX}>{t('users.no_members')}</p>
        ) : (
          <div className={TABLE_WRAP} tabIndex={0}>
            <table className="w-full text-body">
              <caption className="sr-only">{t('users.members_caption', { org: org.name })}</caption>
              <thead className={TABLE_HEAD}>
                <tr>
                  <th scope="col" className={TH_CELL}>{t('users.name')}</th>
                  <th scope="col" className={TH_CELL}>{t('users.email')}</th>
                  <th scope="col" className={TH_CELL}>{t('users.role')}</th>
                  <th scope="col" className={TH_CELL}>{t('users.status')}</th>
                  <th scope="col" className={TH_CELL}><span className="sr-only">{t('users.member.actions')}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hub-slate-200">
                {members.map((m) => (
                  <tr key={m.membershipId}>
                    <th scope="row" className="px-4 py-3 text-left font-normal text-ink">{m.name ?? t('common.none')}</th>
                    <td className="px-4 py-3 text-hub-slate-600 break-all">{m.email}</td>
                    <td className="px-4 py-3 text-hub-slate-600">{m.roleName ?? t('users.no_role')}</td>
                    <td className="px-4 py-3 text-hub-slate-600">{t(`users.status_${m.status}`) || m.status}</td>
                    <td className="px-4 py-3">
                      <MemberActions tenantSlug={tenantSlug} membershipId={m.membershipId} label={m.name ?? m.email} status={m.status}
                        roleId={m.roleId} roles={roles.map((r) => ({ id: r.id, name: r.name }))} messages={messages} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="invitations-h" className="mt-10">
        <h2 id="invitations-h" className="text-body font-semibold text-ink uppercase tracking-wide mb-3">{t('users.invitations')}</h2>
        <InviteForm tenantSlug={tenantSlug} roles={roles.map((r) => ({ id: r.id, name: r.name }))} messages={messages} />
        <div className="mt-4">
          {invitations.length === 0 ? (
            <p className={EMPTY_BOX}>{t('users.inv.none')}</p>
          ) : (
            <div className={TABLE_WRAP} tabIndex={0}>
              <table className="w-full text-body">
                <caption className="sr-only">{t('users.inv.caption', { org: org.name })}</caption>
                <thead className={TABLE_HEAD}>
                  <tr>
                    <th scope="col" className={TH_CELL}>{t('users.inv.email')}</th>
                    <th scope="col" className={TH_CELL}>{t('users.inv.role')}</th>
                    <th scope="col" className={TH_CELL}>{t('users.inv.state')}</th>
                    <th scope="col" className={TH_CELL}>{t('users.inv.expires')}</th>
                    <th scope="col" className={TH_CELL}><span className="sr-only">{t('users.inv.actions')}</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hub-slate-200">
                  {invitations.map((i) => (
                    <tr key={i.id}>
                      <th scope="row" className="px-4 py-3 text-left font-normal text-ink break-all">{i.email}</th>
                      <td className="px-4 py-3 text-hub-slate-600">{i.roleName ?? t('users.no_role')}</td>
                      <td className="px-4 py-3 text-hub-slate-600">{t(`users.inv.state_${i.state}`)}</td>
                      <td className="px-4 py-3 text-hub-slate-600">{i.state === 'usable' || i.state === 'expired' ? fmt.format(i.expiresAt) : t('common.none')}</td>
                      <td className="px-4 py-3">
                        {i.state === 'usable' && <RevokeInvitationButton tenantSlug={tenantSlug} invitationId={i.id} email={i.email} messages={messages} />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="roles-h" className="mt-10">
        <h2 id="roles-h" className="text-body font-semibold text-ink uppercase tracking-wide mb-3">{t('users.roles')}</h2>
        <RolesEditor tenantSlug={tenantSlug} roles={roleCards} catalog={catalog} grantable={grantable} messages={messages} />
      </section>
    </div>
    </TrpcProvider>
  );
}
