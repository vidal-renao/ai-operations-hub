import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RoleDeniedError, createRole, deleteRole, getOrganizationBySlug, listRolesWithUsage, updateRole, withTenant } from '@hub/db';

// No database: every I/O entry point of @hub/db is mocked; the pure rules and Zod schemas stay real.
vi.mock('@hub/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@hub/db')>();
  return {
    ...actual,
    withTenant: vi.fn(), getOrganizationBySlug: vi.fn(),
    listRolesWithUsage: vi.fn(), createRole: vi.fn(), updateRole: vi.fn(), deleteRole: vi.fn(),
  };
});
import { rolesRouter } from './roles.js';
import type { TrpcContext } from '../context.js';

const SLUG = 'novatech-msp';
const TENANT = '00000000-0000-4000-8000-0000000000aa';
const ROLE = '00000000-0000-4000-8000-0000000000b1';
const USER = '00000000-0000-4000-8000-0000000000e1';
const MANAGE = ['platform.users.manage'];
const row = { id: ROLE, name: 'Support', permissions: ['crm.record.view'], version: '2026-12-11 10:00:00.123456+00' };

function caller(permissions: string[], actorId = USER): ReturnType<typeof rolesRouter.createCaller> {
  const ctx: TrpcContext = { tenantSlug: SLUG, userPermissions: permissions, actorId };
  return rolesRouter.createCaller(ctx);
}

beforeEach(() => {
  vi.mocked(getOrganizationBySlug).mockReset().mockResolvedValue({ id: TENANT } as never);
  vi.mocked(withTenant).mockReset().mockImplementation(((_t: string, fn: (db: unknown) => unknown) => Promise.resolve(fn({}))) as never);
  for (const f of [listRolesWithUsage, createRole, updateRole, deleteRole]) vi.mocked(f).mockReset();
});

describe('roles router — permission gate (FR-ROL-08)', () => {
  it('every procedure rejects a caller without platform.users.manage, before touching the database', async () => {
    const c = caller(['crm.record.view']);
    const forbidden = { code: 'FORBIDDEN', message: 'Missing permission: platform.users.manage' };
    await expect(c.list({ tenantSlug: SLUG })).rejects.toMatchObject(forbidden);
    await expect(c.create({ tenantSlug: SLUG, name: 'x', permissions: [] })).rejects.toMatchObject(forbidden);
    await expect(c.update({ tenantSlug: SLUG, roleId: ROLE, name: 'x', version: 'v' })).rejects.toMatchObject(forbidden);
    await expect(c.delete({ tenantSlug: SLUG, roleId: ROLE })).rejects.toMatchObject(forbidden);
    expect(withTenant).not.toHaveBeenCalled();
  });
});

describe('roles router — input validation (Zod at the boundary)', () => {
  it('rejects bad names, bad permission shapes, missing version/changes, non-uuid ids and unknown keys', async () => {
    const c = caller(MANAGE);
    await expect(c.create({ tenantSlug: SLUG, name: '   ', permissions: [] })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(c.create({ tenantSlug: SLUG, name: 'x', permissions: ['Bad Key'] })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(c.create({ tenantSlug: SLUG, name: 'x', permissions: [], tenantId: 'x' } as never)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(c.update({ tenantSlug: SLUG, roleId: ROLE, version: 'v' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(c.update({ tenantSlug: SLUG, roleId: ROLE, name: 'x' } as never)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(c.update({ tenantSlug: SLUG, roleId: 'x', name: 'x', version: 'v' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(c.delete({ tenantSlug: SLUG, roleId: 'x' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(createRole).not.toHaveBeenCalled();
    expect(updateRole).not.toHaveBeenCalled();
  });
});

describe('roles router — behaviour', () => {
  it('list returns roles with usage and exposes no tenant id', async () => {
    vi.mocked(listRolesWithUsage).mockResolvedValue([{ ...row, members: 2, pendingInvitations: 1, tenantId: TENANT } as never]);
    const out = await caller(MANAGE).list({ tenantSlug: SLUG });
    expect(out).toEqual([{ ...row, members: 2, pendingInvitations: 1 }]);
  });

  it('create trims the name and passes the actor, tenant and the rbac.json catalog to the repository', async () => {
    vi.mocked(createRole).mockResolvedValue(row);
    await caller(MANAGE).create({ tenantSlug: SLUG, name: '  Support ', permissions: ['crm.record.view'] });
    const [, tenantId, actor, input, catalog] = vi.mocked(createRole).mock.calls[0]!;
    expect(tenantId).toBe(TENANT);
    expect(actor).toEqual({ userId: USER, permissions: MANAGE });
    expect(input).toEqual({ name: 'Support', permissions: ['crm.record.view'] });
    expect(catalog).toContain('crm.record.view');
    expect(catalog).toContain('platform.users.manage');
    expect(catalog).not.toContain('*');
  });

  it('a demo actor id becomes userId null', async () => {
    vi.mocked(createRole).mockResolvedValue(row);
    await caller(MANAGE, 'demo-user').create({ tenantSlug: SLUG, name: 'x', permissions: [] });
    expect(vi.mocked(createRole).mock.calls[0]![2]).toEqual({ userId: null, permissions: MANAGE });
  });

  it('update forwards only the changed fields and the version, never tenantSlug/roleId inside the input', async () => {
    vi.mocked(updateRole).mockResolvedValue(row);
    await caller(MANAGE).update({ tenantSlug: SLUG, roleId: ROLE, permissions: [], version: 'v1' });
    const [, , , roleId, input] = vi.mocked(updateRole).mock.calls[0]!;
    expect(roleId).toBe(ROLE);
    expect(input).toEqual({ permissions: [], version: 'v1' });
  });

  it('delete returns only the id', async () => {
    vi.mocked(deleteRole).mockResolvedValue(undefined);
    expect(await caller(MANAGE).delete({ tenantSlug: SLUG, roleId: ROLE })).toEqual({ id: ROLE });
  });

  it.each([
    ['BAD_REQUEST', 'unknown_permission'], ['FORBIDDEN', 'owner_role_protected'], ['CONFLICT', 'stale_role'],
    ['CONFLICT', 'role_in_use'], ['PRECONDITION_FAILED', 'self_lockout'], ['NOT_FOUND', 'role_not_found'],
  ] as const)('maps the repository denial %s/%s to a TRPCError with the stable reason', async (code, reason) => {
    vi.mocked(updateRole).mockRejectedValue(new RoleDeniedError(code, reason));
    await expect(caller(MANAGE).update({ tenantSlug: SLUG, roleId: ROLE, name: 'x', version: 'v' })).rejects.toMatchObject({ code, message: reason });
  });

  it('an unexpected error is not turned into a denial', async () => {
    vi.mocked(deleteRole).mockRejectedValue(new Error('db down'));
    await expect(caller(MANAGE).delete({ tenantSlug: SLUG, roleId: ROLE })).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
  });

  it('an unknown tenant is NOT_FOUND without echoing the slug', async () => {
    vi.mocked(getOrganizationBySlug).mockResolvedValue(null as never);
    const e = await caller(MANAGE).list({ tenantSlug: 'secret-slug' }).then(() => null, (x: unknown) => x as Error);
    expect(e).toMatchObject({ code: 'NOT_FOUND' });
    expect(e?.message).not.toContain('secret-slug');
  });
});
