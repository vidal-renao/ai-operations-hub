import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  InvitationDeniedError, changeMember, createInvitation, getOrganizationBySlug, listInvitations, revokeInvitation, withTenant,
} from '@hub/db';

// No database: every I/O entry point of @hub/db is mocked; the pure rules and Zod schemas stay real.
vi.mock('@hub/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@hub/db')>();
  return {
    ...actual,
    withTenant: vi.fn(),
    getOrganizationBySlug: vi.fn(),
    createInvitation: vi.fn(), listInvitations: vi.fn(), revokeInvitation: vi.fn(), changeMember: vi.fn(),
  };
});
import { membersRouter } from './members.js';
import type { TrpcContext } from '../context.js';

const SLUG = 'novatech-msp';
const TENANT = '00000000-0000-4000-8000-0000000000aa';
const ROLE = '00000000-0000-4000-8000-0000000000b1';
const INV = '00000000-0000-4000-8000-0000000000c1';
const MEM = '00000000-0000-4000-8000-0000000000d1';
const USER = '00000000-0000-4000-8000-0000000000e1';
const NOW = new Date('2026-01-01T00:00:00Z');
const MANAGE = ['platform.users.manage'];

function caller(permissions: string[], actorId = USER): ReturnType<typeof membersRouter.createCaller> {
  const ctx: TrpcContext = { tenantSlug: SLUG, userPermissions: permissions, actorId };
  return membersRouter.createCaller(ctx);
}

const invRow = {
  id: INV, tenantId: TENANT, email: 'ana@example.ch', roleId: ROLE, status: 'pending', expectedEntraTid: null,
  invitedBy: USER, acceptedByUserId: null, expiresAt: new Date('2026-01-15T00:00:00Z'), createdAt: NOW, updatedAt: NOW,
};

beforeEach(() => {
  vi.mocked(getOrganizationBySlug).mockReset().mockResolvedValue({ id: TENANT } as never);
  vi.mocked(withTenant).mockReset().mockImplementation(((_t: string, fn: (db: unknown) => unknown) => Promise.resolve(fn({}))) as never);
  vi.mocked(createInvitation).mockReset();
  vi.mocked(listInvitations).mockReset();
  vi.mocked(revokeInvitation).mockReset();
  vi.mocked(changeMember).mockReset();
});

describe('members router — permission gate (FR-INV-11)', () => {
  it('every procedure rejects a caller without platform.users.manage, before touching the database', async () => {
    const c = caller(['crm.record.view']);
    const forbidden = { code: 'FORBIDDEN', message: 'Missing permission: platform.users.manage' };
    await expect(c.listInvitations({ tenantSlug: SLUG })).rejects.toMatchObject(forbidden);
    await expect(c.invite({ tenantSlug: SLUG, email: 'a@b.ch', roleId: ROLE })).rejects.toMatchObject(forbidden);
    await expect(c.revokeInvitation({ tenantSlug: SLUG, invitationId: INV })).rejects.toMatchObject(forbidden);
    await expect(c.changeRole({ tenantSlug: SLUG, membershipId: MEM, roleId: ROLE })).rejects.toMatchObject(forbidden);
    await expect(c.suspendMember({ tenantSlug: SLUG, membershipId: MEM })).rejects.toMatchObject(forbidden);
    await expect(c.reactivateMember({ tenantSlug: SLUG, membershipId: MEM })).rejects.toMatchObject(forbidden);
    expect(withTenant).not.toHaveBeenCalled();
  });

  it('a platform.* holder and an owner pass the gate', async () => {
    vi.mocked(listInvitations).mockResolvedValue([]);
    await expect(caller(['platform.*']).listInvitations({ tenantSlug: SLUG })).resolves.toEqual([]);
    await expect(caller(['*']).listInvitations({ tenantSlug: SLUG })).resolves.toEqual([]);
  });
});

describe('members router — input validation (Zod at the boundary)', () => {
  it('rejects a malformed email, a non-uuid role/ids, a tid that is not a UUID and unknown keys', async () => {
    const c = caller(MANAGE);
    await expect(c.invite({ tenantSlug: SLUG, email: 'nope', roleId: ROLE })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(c.invite({ tenantSlug: SLUG, email: 'a@b.ch', roleId: 'x' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(c.invite({ tenantSlug: SLUG, email: 'a@b.ch', roleId: ROLE, expectedEntraTid: 'common' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(c.invite({ tenantSlug: SLUG, email: 'a@b.ch', roleId: ROLE, status: 'accepted' } as never)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(c.revokeInvitation({ tenantSlug: SLUG, invitationId: 'x' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(c.suspendMember({ tenantSlug: SLUG, membershipId: 'x' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(createInvitation).not.toHaveBeenCalled();
  });
});

describe('members router — behaviour', () => {
  it('invite normalises the email and passes the caller permissions and uuid user id to the repository', async () => {
    vi.mocked(createInvitation).mockResolvedValue(invRow as never);
    const out = await caller(MANAGE).invite({ tenantSlug: SLUG, email: '  Ana@Example.CH ', roleId: ROLE });
    const [, tenantId, actor, input] = vi.mocked(createInvitation).mock.calls[0]!;
    expect(tenantId).toBe(TENANT);
    expect(actor).toEqual({ userId: USER, permissions: MANAGE });
    expect(input).toMatchObject({ email: 'ana@example.ch', roleId: ROLE });
    expect(out).toMatchObject({ id: INV, email: 'ana@example.ch', status: 'pending' });
  });

  it('a non-uuid actor id (demo mode) becomes a null user id instead of breaking the foreign key', async () => {
    vi.mocked(createInvitation).mockResolvedValue(invRow as never);
    await caller(['*'], 'demo-user').invite({ tenantSlug: SLUG, email: 'a@b.ch', roleId: ROLE });
    expect(vi.mocked(createInvitation).mock.calls[0]![2]).toEqual({ userId: null, permissions: ['*'] });
  });

  it('outputs never expose provenance fields (invitedBy, acceptedByUserId, tenantId)', async () => {
    vi.mocked(listInvitations).mockResolvedValue([{ ...invRow, roleName: 'Viewer', state: 'usable' }] as never);
    const [row] = await caller(MANAGE).listInvitations({ tenantSlug: SLUG });
    expect(row).toMatchObject({ id: INV, roleName: 'Viewer', state: 'usable' });
    expect(Object.keys(row!)).not.toEqual(expect.arrayContaining(['invitedBy']));
    expect(row).not.toHaveProperty('invitedBy');
    expect(row).not.toHaveProperty('acceptedByUserId');
    expect(row).not.toHaveProperty('tenantId');
  });

  it('revoke, changeRole, suspend and reactivate delegate with the right arguments', async () => {
    vi.mocked(revokeInvitation).mockResolvedValue({ ...invRow, status: 'revoked' } as never);
    vi.mocked(changeMember).mockResolvedValue({ membershipId: MEM, userId: USER, roleId: ROLE, status: 'active' });
    const c = caller(MANAGE);
    await expect(c.revokeInvitation({ tenantSlug: SLUG, invitationId: INV })).resolves.toMatchObject({ status: 'revoked' });
    await c.changeRole({ tenantSlug: SLUG, membershipId: MEM, roleId: ROLE });
    await c.suspendMember({ tenantSlug: SLUG, membershipId: MEM });
    await c.reactivateMember({ tenantSlug: SLUG, membershipId: MEM });
    expect(vi.mocked(changeMember).mock.calls.map((x) => x[4])).toEqual([
      { type: 'set_role', roleId: ROLE }, { type: 'suspend' }, { type: 'reactivate' },
    ]);
  });

  it('an unknown tenant slug is NOT_FOUND without echoing the slug', async () => {
    vi.mocked(getOrganizationBySlug).mockResolvedValue(null as never);
    const e = await caller(MANAGE).listInvitations({ tenantSlug: 'secret-slug' }).catch((x: unknown) => x);
    expect(e).toMatchObject({ code: 'NOT_FOUND' });
    expect(String((e as Error).message)).not.toContain('secret-slug');
  });
});

describe('members router — error mapping (InvitationDeniedError → TRPCError)', () => {
  it.each([
    ['FORBIDDEN', 'role_exceeds_actor'], ['CONFLICT', 'already_invited'], ['NOT_FOUND', 'role_not_found'],
    ['PRECONDITION_FAILED', 'last_owner'], ['TOO_MANY_REQUESTS', 'rate_limit'],
  ] as const)('%s keeps its code and exposes only the stable reason', async (code, reason) => {
    vi.mocked(changeMember).mockRejectedValue(new InvitationDeniedError(code, reason));
    const e = await caller(MANAGE).suspendMember({ tenantSlug: SLUG, membershipId: MEM }).catch((x: unknown) => x);
    expect(e).toMatchObject({ code, message: reason });
  });

  it('unexpected errors are not swallowed or turned into denials', async () => {
    vi.mocked(createInvitation).mockRejectedValue(new Error('db down'));
    await expect(caller(MANAGE).invite({ tenantSlug: SLUG, email: 'a@b.ch', roleId: ROLE })).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
  });
});
