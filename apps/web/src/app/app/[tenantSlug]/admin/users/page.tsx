import { hubConfig } from '@hub/core';
import { listTenantMembers, listTenantRoles, withTenant } from '@hub/db';
import { requireTenantPermission } from '@/lib/authorization';
import {
  addMemberAction, createRoleAction, deleteRoleAction, updateMemberAction, updateRoleAction,
} from './actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ notice?: string; error?: string }>;
}

export default async function UsersAdminPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const query = await searchParams;
  const session = await requireTenantPermission(tenantSlug, 'platform.users.manage');
  const tenantId = session.tenantId!;

  const [members, roles] = await withTenant(tenantId, async (db) =>
    Promise.all([listTenantMembers(db, tenantId), listTenantRoles(db, tenantId)]),
  );
  const permissions = hubConfig.rbac.permissions;

  return (
    <div className="p-6 max-w-6xl space-y-8">
      <header>
        <h1 className="text-h2 font-bold text-ink">Users & roles</h1>
        <p className="mt-1 text-hub-slate-600">Membership and authorization for this organization only.</p>
      </header>

      {query.notice ? <p role="status" className="rounded-md bg-primary-bg px-4 py-3 text-body text-ink">{query.notice.replaceAll('_', ' ')}</p> : null}
      {query.error ? <p role="alert" className="rounded-md bg-hub-slate-100 px-4 py-3 text-body text-ink">{query.error.replaceAll('_', ' ')}</p> : null}

      <section className="rounded-xl border border-hub-slate-200 bg-white p-5 shadow-card">
        <h2 className="text-subhead font-semibold text-ink">Add registered user</h2>
        <p className="mt-1 text-small text-hub-slate-500">The email must already have a verified AI Operations Hub account.</p>
        <form action={addMemberAction} className="mt-4 grid gap-3 md:grid-cols-[1fr_14rem_auto]">
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <input name="email" type="email" required placeholder="user@company.com" className="rounded-md border border-hub-slate-300 px-3 py-2" />
          <select name="roleId" required className="rounded-md border border-hub-slate-300 px-3 py-2 bg-white">
            {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
          </select>
          <button className="rounded-md bg-primary px-4 py-2 font-semibold text-white">Add member</button>
        </form>
      </section>

      <section>
        <h2 className="text-subhead font-semibold text-ink mb-3">Members</h2>
        <div className="overflow-x-auto rounded-xl border border-hub-slate-200 bg-white shadow-card">
          <table className="min-w-full text-body">
            <thead className="bg-hub-slate-100 text-left text-small uppercase tracking-wide text-hub-slate-600">
              <tr><th className="p-3">User</th><th className="p-3">Role</th><th className="p-3">Status</th><th className="p-3">Action</th></tr>
            </thead>
            <tbody className="divide-y divide-hub-slate-200">
              {members.map((member) => (
                <tr key={member.membershipId}>
                  <td className="p-3"><strong className="block text-ink">{member.name ?? member.email}</strong><span className="text-small text-hub-slate-500">{member.email}</span></td>
                  <td className="p-3" colSpan={3}>
                    <form action={updateMemberAction} className="grid gap-2 sm:grid-cols-[12rem_9rem_auto]">
                      <input type="hidden" name="tenantSlug" value={tenantSlug} />
                      <input type="hidden" name="membershipId" value={member.membershipId} />
                      <select name="roleId" defaultValue={member.roleId ?? ''} required className="rounded-md border border-hub-slate-300 px-2 py-1.5 bg-white">
                        {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                      </select>
                      <select name="status" defaultValue={member.status} className="rounded-md border border-hub-slate-300 px-2 py-1.5 bg-white">
                        <option value="active">Active</option><option value="suspended">Suspended</option>
                      </select>
                      <button className="justify-self-start rounded-md border border-hub-slate-300 px-3 py-1.5 font-medium">Save</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-subhead font-semibold text-ink">Roles</h2>
        <form action={createRoleAction} className="rounded-xl border border-hub-slate-200 bg-white p-5 shadow-card">
          <input type="hidden" name="tenantSlug" value={tenantSlug} />
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex-1 min-w-52"><span className="block text-small font-medium text-ink mb-1">New role name</span><input name="name" required minLength={2} maxLength={80} className="w-full rounded-md border border-hub-slate-300 px-3 py-2" /></label>
            <button className="rounded-md bg-primary px-4 py-2 font-semibold text-white">Create role</button>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {permissions.map((permission) => <label key={permission.key} className="flex gap-2 text-small"><input type="checkbox" name="permissions" value={permission.key} /> <span>{permission.label}</span></label>)}
          </div>
        </form>

        {roles.map((role) => (
          <form key={role.id} action={updateRoleAction} className="rounded-xl border border-hub-slate-200 bg-white p-5 shadow-card">
            <input type="hidden" name="tenantSlug" value={tenantSlug} /><input type="hidden" name="roleId" value={role.id} />
            <div className="flex items-center gap-3">
              <input name="name" defaultValue={role.name} disabled={role.permissions.includes('*')} className="rounded-md border border-hub-slate-300 px-3 py-2 font-semibold" />
              {role.permissions.includes('*') ? <span className="text-small text-hub-slate-500">Protected owner role</span> : <button className="rounded-md border border-hub-slate-300 px-3 py-2 font-medium">Save role</button>}
            </div>
            {!role.permissions.includes('*') ? <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {permissions.map((permission) => <label key={permission.key} className="flex gap-2 text-small"><input type="checkbox" name="permissions" value={permission.key} defaultChecked={role.permissions.includes(permission.key)} /> <span>{permission.label}</span></label>)}
            </div> : null}
            {!role.permissions.includes('*') ? <button formAction={deleteRoleAction} className="mt-4 text-small font-medium text-hub-slate-600 hover:text-ink">Delete unused role</button> : null}
          </form>
        ))}
      </section>
    </div>
  );
}
