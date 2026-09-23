import { hubConfig } from '@hub/core';
import { listTenantMembers, listTenantRoles, withTenant } from '@hub/db';
import { requireTenantPermission } from '@/lib/authorization';
import { getTranslations } from '@/lib/i18n';
import {
  addMemberAction, createRoleAction, deleteRoleAction, updateMemberAction, updateRoleAction,
} from './actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}

export default async function UsersAdminPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const [query,t]=await Promise.all([searchParams,getTranslations('admin.users')]);
  const session=await requireTenantPermission(tenantSlug,'platform.users.manage');
  const tenantId=session.tenantId!;
  const [members,roles]=await withTenant(tenantId,async(db)=>Promise.all([listTenantMembers(db,tenantId),listTenantRoles(db,tenantId)]));
  const permissions=hubConfig.rbac.permissions;
  const message=(code:string|undefined)=>code?(t(`messages.${code}`)||code.replaceAll('_',' ')):'';

  return <div className="p-6 max-w-6xl space-y-8">
    <header><h1 className="text-h2 font-bold text-ink">{t('title')}</h1><p className="mt-1 text-hub-slate-600">{t('subtitle')}</p></header>
    {query.notice?<p role="status" className="rounded-md bg-primary-bg px-4 py-3 text-body text-ink">{message(query.notice)}</p>:null}
    {query.error?<p role="alert" className="rounded-md bg-hub-slate-100 px-4 py-3 text-body text-ink">{message(query.error)}</p>:null}

    <section className="rounded-xl border border-hub-slate-200 bg-white p-5 shadow-card">
      <h2 className="text-subhead font-semibold text-ink">{t('add_title')}</h2><p className="mt-1 text-small text-hub-slate-500">{t('add_hint')}</p>
      <form action={addMemberAction} className="mt-4 grid gap-3 md:grid-cols-[1fr_14rem_auto]">
        <input type="hidden" name="tenantSlug" value={tenantSlug}/><input name="email" type="email" required placeholder={t('email_placeholder')} aria-label={t('email_label')} className="rounded-md border border-hub-slate-300 px-3 py-2"/>
        <select name="roleId" required className="rounded-md border border-hub-slate-300 px-3 py-2 bg-white">{roles.map((role)=><option key={role.id} value={role.id}>{role.name}</option>)}</select>
        <button className="rounded-md bg-primary px-4 py-2 font-semibold text-white">{t('add')}</button>
      </form>
    </section>

    <section><h2 className="text-subhead font-semibold text-ink mb-3">{t('members')}</h2>
      <div className="overflow-x-auto rounded-xl border border-hub-slate-200 bg-white shadow-card"><table className="min-w-full text-body">
        <thead className="bg-hub-slate-100 text-left text-small uppercase tracking-wide text-hub-slate-600"><tr><th className="p-3">{t('user')}</th><th className="p-3">{t('role')}</th><th className="p-3">{t('status')}</th><th className="p-3">{t('action')}</th></tr></thead>
        <tbody className="divide-y divide-hub-slate-200">{members.map((member)=><tr key={member.membershipId}>
          <td className="p-3"><strong className="block text-ink">{member.name??member.email}</strong><span className="text-small text-hub-slate-500">{member.email}</span></td>
          <td className="p-3" colSpan={3}><form action={updateMemberAction} className="grid gap-2 sm:grid-cols-[12rem_9rem_auto]">
            <input type="hidden" name="tenantSlug" value={tenantSlug}/><input type="hidden" name="membershipId" value={member.membershipId}/>
            <select name="roleId" defaultValue={member.roleId??''} required className="rounded-md border border-hub-slate-300 px-2 py-1.5 bg-white">{roles.map((role)=><option key={role.id} value={role.id}>{role.name}</option>)}</select>
            <select name="status" defaultValue={member.status} className="rounded-md border border-hub-slate-300 px-2 py-1.5 bg-white"><option value="active">{t('active')}</option><option value="suspended">{t('suspended')}</option></select>
            <button className="justify-self-start rounded-md border border-hub-slate-300 px-3 py-1.5 font-medium">{t('save')}</button>
          </form></td>
        </tr>)}</tbody>
      </table></div>
    </section>

    <section className="space-y-4"><h2 className="text-subhead font-semibold text-ink">{t('roles')}</h2>
      <form action={createRoleAction} className="rounded-xl border border-hub-slate-200 bg-white p-5 shadow-card">
        <input type="hidden" name="tenantSlug" value={tenantSlug}/>
        <div className="flex flex-wrap items-end gap-3"><label className="flex-1 min-w-52"><span className="block text-small font-medium text-ink mb-1">{t('new_role')}</span><input name="name" required minLength={2} maxLength={80} className="w-full rounded-md border border-hub-slate-300 px-3 py-2"/></label><button className="rounded-md bg-primary px-4 py-2 font-semibold text-white">{t('create_role')}</button></div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{permissions.map((permission)=><label key={permission.key} className="flex gap-2 text-small"><input type="checkbox" name="permissions" value={permission.key}/><span>{t(`permissions.${permission.key.replaceAll('.', '_')}`) || permission.label}</span></label>)}</div>
      </form>
      {roles.map((role)=><form key={role.id} action={updateRoleAction} className="rounded-xl border border-hub-slate-200 bg-white p-5 shadow-card">
        <input type="hidden" name="tenantSlug" value={tenantSlug}/><input type="hidden" name="roleId" value={role.id}/>
        <div className="flex items-center gap-3"><input name="name" defaultValue={role.name} disabled={role.permissions.includes('*')} className="rounded-md border border-hub-slate-300 px-3 py-2 font-semibold"/>{role.permissions.includes('*')?<span className="text-small text-hub-slate-500">{t('owner_locked')}</span>:<button className="rounded-md border border-hub-slate-300 px-3 py-2 font-medium">{t('save_role')}</button>}</div>
        {!role.permissions.includes('*')?<div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{permissions.map((permission)=><label key={permission.key} className="flex gap-2 text-small"><input type="checkbox" name="permissions" value={permission.key} defaultChecked={role.permissions.includes(permission.key)}/><span>{t(`permissions.${permission.key.replaceAll('.', '_')}`) || permission.label}</span></label>)}</div>:null}
        {!role.permissions.includes('*')?<button formAction={deleteRoleAction} className="mt-4 text-small font-medium text-hub-slate-600 hover:text-ink">{t('delete_role')}</button>:null}
      </form>)}
    </section>
  </div>;
}
