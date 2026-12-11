import { beforeEach, describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import type { HubDb } from '../client.js';
import { provisionOrganizationForUser } from './onboarding.js';

const state = vi.hoisted(() => ({
  existing: [] as unknown[][],
  queries: [] as Array<{ query: string; params: unknown[] }>,
  failure: '' as string,
}));
const execute = vi.fn(async (query: string, params: unknown[]) => {
  state.queries.push({ query, params });
  if (state.failure && query.includes(state.failure)) throw new Error('database rejected operation');
  return { rows: query.startsWith('select ') && query.includes('from "hub"."user"') ? state.existing : [] };
});
const transaction = vi.fn(async <T>(operation: (tx: HubDb) => Promise<T>): Promise<T> => {
  const tx = drizzle(execute);
  return operation(tx as unknown as HubDb);
});
vi.mock('../client.js', () => ({ getServiceDb: () => ({ transaction }) }));

const input = {
  authUserId: '3ef1c323-ea65-41bb-84d9-18a9ee24b233',
  email: 'owner@example.test', name: 'Example company', industry: 'hotel', activeModules: ['crm'],
};
const ACTOR = 'e97dbe1f-a174-4585-a76c-1ea157c11b4b';
const TENANT = '33fb3446-c32e-48d2-9ebc-ce17a82671d9';
const ROLE = 'f02f1a94-e8c9-4a1a-aeb1-78285cb5ccdc';
interface ExistingAssignment {
  actorId: string;
  tenantId: string | null;
  slug: string | null;
  permissions: string[] | null;
  membershipStatus: string | null;
  organizationStatus: string | null;
  roleId: string | null;
}

function existing(patch: Partial<ExistingAssignment> = {}): unknown[] {
  const row: ExistingAssignment = {
    actorId: ACTOR,
    tenantId: TENANT,
    slug: 'existing-workspace',
    permissions: ['crm.record.view'],
    membershipStatus: 'active',
    organizationStatus: 'active',
    roleId: ROLE,
    ...patch,
  };
  return [
    row.actorId, row.tenantId, row.slug, row.permissions,
    row.membershipStatus, row.organizationStatus, row.roleId,
  ];
}

beforeEach(() => {
  state.existing = [];
  state.queries = [];
  state.failure = '';
  execute.mockClear();
  transaction.mockClear();
});

describe('FR-CRMSEC-03 — single-company self registration', () => {
  it('creates identity, company, owner membership and audit in one transaction', async () => {
    const result = await provisionOrganizationForUser(input);
    expect(transaction).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ permissions: ['*'] });
    expect(result.actorId).toMatch(/^[a-f0-9-]{36}$/);
    expect(result.tenantId).toMatch(/^[a-f0-9-]{36}$/);
    expect(result.tenantSlug).toBe(`workspace-${result.tenantId}`);
    const insertions = state.queries.filter(({ query }) => query.startsWith('insert '));
    expect(insertions.map(({ query }) => query.match(/insert into "hub"\."(\w+)"/)?.[1]))
      .toEqual(['user', 'organization', 'role', 'membership', 'audit_log']);
    expect(insertions[0]!.params).toContain(input.authUserId);
    expect(insertions[0]!.params).toContain('supabase');
    expect(insertions[1]!.params).toContain(input.name);
    expect(insertions[1]!.params).toContain(input.industry);
    expect(insertions[2]!.params).toContain('Owner');
    expect(insertions[3]!.params).toContain(result.actorId);
    expect(insertions[3]!.params).toContain(result.tenantId);
    expect(insertions[4]!.params).toContain('organization.create');
  });

  it('serializes registrations for the verified identity before looking it up', async () => {
    await provisionOrganizationForUser(input);
    expect(state.queries[0]!.query).toContain('pg_advisory_xact_lock');
    expect(state.queries[0]!.params).toContain(input.authUserId);
    const lookup = state.queries[1]!;
    expect(lookup.query).toContain('"user"."provider_account_id"');
    expect(lookup.params).toEqual(['supabase', input.authUserId, 2]);
    expect(lookup.query).not.toContain('"email"');
    const tenantSetting = state.queries.findIndex(({ query }) => query.includes('set_config'));
    const roleInsertion = state.queries.findIndex(({ query }) => query.startsWith('insert into "hub"."role"'));
    expect(tenantSetting).toBeGreaterThan(1);
    expect(tenantSetting).toBeLessThan(roleInsertion);
  });

  it('returns the assigned company on retry without changing its sector or modules', async () => {
    state.existing = [existing()];
    await expect(provisionOrganizationForUser({ ...input, industry: 'it_msp', activeModules: ['itsm'] }))
      .resolves.toEqual({ actorId: ACTOR, tenantId: TENANT, tenantSlug: 'existing-workspace', permissions: ['crm.record.view'] });
    expect(state.queries.some(({ query }) => query.startsWith('insert ') || query.startsWith('update '))).toBe(false);
  });

  it.each([
    ['profile without membership', [existing({ tenantId: null, slug: null, permissions: null, membershipStatus: null, organizationStatus: null, roleId: null })]],
    ['inactive membership', [existing({ membershipStatus: 'inactive' })]],
    ['inactive company', [existing({ organizationStatus: 'inactive' })]],
    ['role from another tenant or absent role', [existing({ roleId: null, permissions: null })]],
    ['multiple memberships including inactive', [existing(), existing({ membershipStatus: 'inactive' })]],
    ['duplicate linked identities', [existing(), existing({ actorId: '45c0a97e-d29a-48d7-a18f-fdc4db15a7e0' })]],
  ])('rejects %s without granting another company', async (_name, rows) => {
    state.existing = rows;
    await expect(provisionOrganizationForUser(input)).rejects.toThrow('Existing account cannot be provisioned');
    expect(state.queries.some(({ query }) => query.startsWith('insert '))).toBe(false);
  });

  it('propagates an email uniqueness failure and never links by email', async () => {
    state.failure = 'insert into "hub"."user"';
    await expect(provisionOrganizationForUser(input)).rejects.toMatchObject({ cause: { message: 'database rejected operation' } });
    expect(state.queries.some(({ query }) => query.startsWith('insert into "hub"."organization"'))).toBe(false);
    expect(state.queries.some(({ query }) => query.includes('"email" ='))).toBe(false);
  });

  it('propagates audit failure through the transaction without reporting success', async () => {
    state.failure = 'insert into "hub"."audit_log"';
    await expect(provisionOrganizationForUser(input)).rejects.toMatchObject({ cause: { message: 'database rejected operation' } });
    expect(transaction).toHaveBeenCalledOnce();
  });
});
