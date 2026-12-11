import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { recordTableQualified } from '../test-support/sql.js';
import { getSupabaseMembership } from './auth.js';

const state = vi.hoisted(() => ({ rows: [] as unknown[][] }));
const execute = vi.fn<(query: string, params: unknown[]) => Promise<{ rows: unknown[][] }>>()
  .mockImplementation(async () => ({ rows: state.rows }));

vi.mock('../client.js', () => ({ getServiceDb: () => drizzle(recordTableQualified(execute)) }));

const AUTH_USER_ID = 'e2c76b32-3912-4e58-b0f6-4c9ef6b7b5b4';
const ACTOR_ID = '71c8d886-04c8-40db-aa57-de14cbe787d3';
const TENANT_ID = '52990dd4-7f3d-49dd-8ed2-beab4ce96f59';
const ROLE_ID = '890e963d-2471-4266-b4fd-8d3ce844b0ee';

interface MembershipRow {
  actorId: string;
  tenantId: string | null;
  tenantSlug: string | null;
  permissions: string[] | null;
  membershipStatus: string | null;
  organizationStatus: string | null;
  roleId: string | null;
}

function row(patch: Partial<MembershipRow> = {}): unknown[] {
  const values: MembershipRow = {
    actorId: ACTOR_ID,
    tenantId: TENANT_ID,
    tenantSlug: 'novatech-msp',
    permissions: ['itsm.ticket.view'],
    membershipStatus: 'active',
    organizationStatus: 'active',
    roleId: ROLE_ID,
    ...patch,
  };
  return [
    values.actorId, values.tenantId, values.tenantSlug, values.permissions,
    values.membershipStatus, values.organizationStatus, values.roleId,
  ];
}

beforeEach(() => {
  execute.mockClear();
  state.rows = [];
});

describe('Supabase identity membership resolution', () => {
  it('returns the existing actor and permissions for one active company membership', async () => {
    state.rows = [row()];
    await expect(getSupabaseMembership(AUTH_USER_ID)).resolves.toEqual({
      actorId: ACTOR_ID,
      tenantId: TENANT_ID,
      tenantSlug: 'novatech-msp',
      permissions: ['itsm.ticket.view'],
    });
  });

  it('looks up the provider identity, includes all memberships and limits ambiguity detection to two rows', async () => {
    state.rows = [row()];
    await getSupabaseMembership(AUTH_USER_ID);
    expect(execute).toHaveBeenCalledOnce();
    const [query, params] = execute.mock.calls[0]!;
    expect(params).toEqual(['supabase', AUTH_USER_ID, 2]);
    expect(query).toContain('"user"."provider" = $1');
    expect(query).toContain('"user"."provider_account_id" = $2');
    expect(query).toContain('left join "hub"."membership"');
    expect(query).toContain('left join "hub"."organization"');
    expect(query).toContain('left join "hub"."role"');
    expect(query).toContain('"role"."tenant_id" = "membership"."tenant_id"');
    expect(query).not.toContain('"email"');
    expect(query).not.toContain('"membership"."status" =');
  });

  it('rejects an identity that has no linked hub user', async () => {
    await expect(getSupabaseMembership(AUTH_USER_ID)).resolves.toBeNull();
  });

  it.each([
    { name: 'unassigned company', patch: { tenantId: null, tenantSlug: null, permissions: null, membershipStatus: null, organizationStatus: null, roleId: null } },
    { name: 'inactive membership', patch: { membershipStatus: 'inactive' } },
    { name: 'inactive organization', patch: { organizationStatus: 'inactive' } },
    { name: 'unassigned role', patch: { permissions: null, roleId: null } },
    { name: 'role from another tenant excluded by join', patch: { permissions: null, roleId: null } },
  ])('rejects $name', async ({ patch }) => {
    state.rows = [row(patch)];
    await expect(getSupabaseMembership(AUTH_USER_ID)).resolves.toBeNull();
  });

  it('allows an existing role with an empty permission set', async () => {
    state.rows = [row({ permissions: [] })];
    await expect(getSupabaseMembership(AUTH_USER_ID)).resolves.toMatchObject({ permissions: [] });
  });

  it('rejects multiple company memberships even when one is inactive', async () => {
    state.rows = [row(), row({ membershipStatus: 'inactive' })];
    await expect(getSupabaseMembership(AUTH_USER_ID)).resolves.toBeNull();
  });

  it('rejects multiple hub identities linked to the same provider identity', async () => {
    state.rows = [row(), row({ actorId: '34a3847c-ccdf-4811-8dcc-f61fa91578c3' })];
    await expect(getSupabaseMembership(AUTH_USER_ID)).resolves.toBeNull();
  });

  it('propagates DB failures instead of treating them as an authorized membership', async () => {
    const failure = new Error('database unavailable');
    execute.mockRejectedValueOnce(failure);
    // drizzle >=0.45 wraps driver failures in DrizzleQueryError; the original stays in `cause`.
    await expect(getSupabaseMembership(AUTH_USER_ID)).rejects.toMatchObject({ cause: failure });
  });
});
