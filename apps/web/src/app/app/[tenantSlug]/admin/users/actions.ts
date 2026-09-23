'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { hubConfig } from '@hub/core';
import {
  addRegisteredUserMembership, audit, countOtherActiveOwners, createTenantRole,
  deleteTenantRole, getOrganizationSettings, listTenantMembers, listTenantRoles, updateMembership, updateTenantRole, withTenant,
} from '@hub/db';
import { requireTenantPermission } from '@/lib/authorization';
import { isEmailDomainAllowed } from '@/lib/email-domain-policy';

function adminPath(tenantSlug: string, notice?: string, error?: string): string {
  const query = new URLSearchParams();
  if (notice) query.set('notice', notice);
  if (error) query.set('error', error);
  const suffix = query.toString();
  return `/app/${tenantSlug}/admin/users${suffix ? `?${suffix}` : ''}`;
}

function allowedPermissionKeys(): Set<string> {
  return new Set(hubConfig.rbac.permissions.map((item) => item.key));
}

function parsePermissions(formData: FormData): string[] {
  const allowed = allowedPermissionKeys();
  return formData.getAll('permissions').map(String).filter((key) => allowed.has(key));
}

export async function addMemberAction(formData: FormData): Promise<void> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '');
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const roleId = String(formData.get('roleId') ?? '');
  const session = await requireTenantPermission(tenantSlug, 'platform.users.manage');

  if (!email || !roleId || !session.tenantId) redirect(adminPath(tenantSlug, undefined, 'invalid_member'));

  const added = await withTenant(session.tenantId, async (db) => {
    const settings = await getOrganizationSettings(db, session.tenantId!);
    if (!isEmailDomainAllowed(email, settings?.allowedEmailDomains ?? [])) return 'domain_not_allowed' as const;

    const result = await addRegisteredUserMembership(db, { tenantId: session.tenantId!, email, roleId });
    if (!result) return null;
    await audit(db, {
      tenantId: session.tenantId!, actorId: session.actorId,
      action: 'membership.upsert', entityType: 'membership', entityId: result.id,
      payload: { userId: result.userId, roleId: result.roleId, status: result.status },
    });
    return result;
  });

  if (added === 'domain_not_allowed') redirect(adminPath(tenantSlug, undefined, 'domain_not_allowed'));
  if (!added) redirect(adminPath(tenantSlug, undefined, 'user_not_registered'));
  revalidatePath(adminPath(tenantSlug));
  redirect(adminPath(tenantSlug, 'member_saved'));
}

export async function updateMemberAction(formData: FormData): Promise<void> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '');
  const membershipId = String(formData.get('membershipId') ?? '');
  const roleId = String(formData.get('roleId') ?? '');
  const statusRaw = String(formData.get('status') ?? 'active');
  const status = statusRaw === 'suspended' ? 'suspended' as const : 'active' as const;
  const session = await requireTenantPermission(tenantSlug, 'platform.users.manage');
  if (!session.tenantId || !membershipId || !roleId) redirect(adminPath(tenantSlug, undefined, 'invalid_member'));

  const outcome = await withTenant(session.tenantId, async (db) => {
    const [members, roles] = await Promise.all([
      listTenantMembers(db, session.tenantId!),
      listTenantRoles(db, session.tenantId!),
    ]);
    const current = members.find((m) => m.membershipId === membershipId);
    const nextRole = roles.find((r) => r.id === roleId);
    if (!current || !nextRole) return 'invalid';

    const removingOwner =
      current.status === 'active' &&
      current.permissions.includes('*') &&
      (status !== 'active' || !nextRole.permissions.includes('*'));
    if (removingOwner && await countOtherActiveOwners(db, session.tenantId!, membershipId) === 0) {
      return 'last_owner';
    }

    const updated = await updateMembership(db, {
      tenantId: session.tenantId!, membershipId, roleId, status,
    });
    await audit(db, {
      tenantId: session.tenantId!, actorId: session.actorId,
      action: 'membership.update', entityType: 'membership', entityId: updated.id,
      payload: { roleId: updated.roleId, status: updated.status },
    });
    return 'ok';
  });

  if (outcome !== 'ok') redirect(adminPath(tenantSlug, undefined, outcome));
  revalidatePath(adminPath(tenantSlug));
  redirect(adminPath(tenantSlug, 'member_updated'));
}

export async function createRoleAction(formData: FormData): Promise<void> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '');
  const name = String(formData.get('name') ?? '').trim();
  const permissions = parsePermissions(formData);
  const session = await requireTenantPermission(tenantSlug, 'platform.users.manage');
  if (!session.tenantId || name.length < 2 || name.length > 80) redirect(adminPath(tenantSlug, undefined, 'invalid_role'));

  try {
    await withTenant(session.tenantId, async (db) => {
      const created = await createTenantRole(db, { tenantId: session.tenantId!, name, permissions });
      await audit(db, {
        tenantId: session.tenantId!, actorId: session.actorId,
        action: 'role.create', entityType: 'role', entityId: created.id,
        payload: { name: created.name, permissions: created.permissions },
      });
    });
  } catch {
    redirect(adminPath(tenantSlug, undefined, 'role_exists'));
  }
  revalidatePath(adminPath(tenantSlug));
  redirect(adminPath(tenantSlug, 'role_created'));
}

export async function updateRoleAction(formData: FormData): Promise<void> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '');
  const roleId = String(formData.get('roleId') ?? '');
  const name = String(formData.get('name') ?? '').trim();
  const permissions = parsePermissions(formData);
  const session = await requireTenantPermission(tenantSlug, 'platform.users.manage');
  if (!session.tenantId || !roleId || name.length < 2 || name.length > 80) redirect(adminPath(tenantSlug, undefined, 'invalid_role'));

  const roles = await withTenant(session.tenantId, (db) => listTenantRoles(db, session.tenantId!));
  const current = roles.find((r) => r.id === roleId);
  if (!current) redirect(adminPath(tenantSlug, undefined, 'invalid_role'));
  if (current.permissions.includes('*')) redirect(adminPath(tenantSlug, undefined, 'owner_role_locked'));

  try {
    await withTenant(session.tenantId, async (db) => {
      const updated = await updateTenantRole(db, { id: roleId, tenantId: session.tenantId!, name, permissions });
      await audit(db, {
        tenantId: session.tenantId!, actorId: session.actorId,
        action: 'role.update', entityType: 'role', entityId: updated.id,
        payload: { name: updated.name, permissions: updated.permissions },
      });
    });
  } catch {
    redirect(adminPath(tenantSlug, undefined, 'role_update_failed'));
  }
  revalidatePath(adminPath(tenantSlug));
  redirect(adminPath(tenantSlug, 'role_updated'));
}

export async function deleteRoleAction(formData: FormData): Promise<void> {
  const tenantSlug = String(formData.get('tenantSlug') ?? '');
  const roleId = String(formData.get('roleId') ?? '');
  const session = await requireTenantPermission(tenantSlug, 'platform.users.manage');
  if (!session.tenantId || !roleId) redirect(adminPath(tenantSlug, undefined, 'invalid_role'));

  const roles = await withTenant(session.tenantId, (db) => listTenantRoles(db, session.tenantId!));
  const current = roles.find((r) => r.id === roleId);
  if (!current || current.permissions.includes('*')) redirect(adminPath(tenantSlug, undefined, 'owner_role_locked'));

  const deleted = await withTenant(session.tenantId, async (db) => {
    const ok = await deleteTenantRole(db, session.tenantId!, roleId);
    if (ok) {
      await audit(db, {
        tenantId: session.tenantId!, actorId: session.actorId,
        action: 'role.delete', entityType: 'role', entityId: roleId,
        payload: { name: current.name },
      });
    }
    return ok;
  });
  if (!deleted) redirect(adminPath(tenantSlug, undefined, 'role_in_use'));
  revalidatePath(adminPath(tenantSlug));
  redirect(adminPath(tenantSlug, 'role_deleted'));
}
