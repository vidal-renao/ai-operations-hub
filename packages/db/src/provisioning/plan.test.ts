import { describe, expect, it } from 'vitest';
import { parseProvisionFile, planProvisioning, type ProvisionState } from './plan.js';

const T1 = 't1-id';
const state = (over: Partial<ProvisionState> = {}): ProvisionState => ({
  tenants: [{ id: T1, slug: 'acme' }],
  roles: [{ id: 'r-owner', tenantId: T1, name: 'Owner' }, { id: 'r-admin', tenantId: T1, name: 'Admin' }],
  users: [],
  memberships: [],
  ...over,
});
const entry = { email: 'Ana@Example.ch', tenantSlug: 'acme', role: 'Owner' };

describe('parseProvisionFile', () => {
  it('normalises the email (trim + lowercase) and accepts an optional name', () => {
    const r = parseProvisionFile({ users: [{ ...entry, email: '  Ana@Example.CH ', name: 'Ana' }] });
    expect(r.users[0]).toMatchObject({ email: 'ana@example.ch', name: 'Ana' });
  });
  it('rejects invalid emails, empty lists and unknown keys', () => {
    expect(() => parseProvisionFile({ users: [{ ...entry, email: 'not-an-email' }] })).toThrow();
    expect(() => parseProvisionFile({ users: [] })).toThrow();
    expect(() => parseProvisionFile({ users: [{ ...entry, status: 'suspended' }] })).toThrow();
  });
  it('rejects the same email twice for the same tenant', () => {
    expect(() => parseProvisionFile({ users: [entry, { ...entry, email: 'ana@example.ch', role: 'Admin' }] })).toThrow(/duplicate/i);
  });
  it('allows the same email in different tenants', () => {
    expect(() => parseProvisionFile({ users: [entry, { ...entry, tenantSlug: 'other' }] })).not.toThrow();
  });
});

describe('planProvisioning', () => {
  const plan = (s: ProvisionState, e = entry) => planProvisioning(parseProvisionFile({ users: [e] }).users, s);

  it('creates user + membership for a new person', () => {
    const p = plan(state());
    expect(p.ok).toBe(true);
    expect(p.items[0]).toMatchObject({ kind: 'create_user_and_membership', tenantId: T1, roleId: 'r-owner', email: 'ana@example.ch' });
  });
  it('only creates the membership when the user already exists', () => {
    const p = plan(state({ users: [{ id: 'u1', email: 'ana@example.ch' }] }));
    expect(p.items[0]).toMatchObject({ kind: 'create_membership', userId: 'u1' });
  });
  it('is idempotent: an identical active membership is a no-op', () => {
    const p = plan(state({
      users: [{ id: 'u1', email: 'ana@example.ch' }],
      memberships: [{ tenantId: T1, userId: 'u1', roleId: 'r-owner', status: 'active' }],
    }));
    expect(p.ok).toBe(true);
    expect(p.items[0]?.kind).toBe('noop');
  });
  it('never changes an existing membership: other role or non-active status is a conflict that blocks apply', () => {
    const base = { users: [{ id: 'u1', email: 'ana@example.ch' }] };
    const differentRole = plan(state({ ...base, memberships: [{ tenantId: T1, userId: 'u1', roleId: 'r-admin', status: 'active' }] }));
    const suspended = plan(state({ ...base, memberships: [{ tenantId: T1, userId: 'u1', roleId: 'r-owner', status: 'suspended' }] }));
    for (const p of [differentRole, suspended]) {
      expect(p.items[0]?.kind).toBe('conflict');
      expect(p.ok).toBe(false);
    }
  });
  it('errors on an unknown tenant or role (it never creates tenants or roles)', () => {
    expect(plan(state(), { ...entry, tenantSlug: 'nope' }).items[0]?.kind).toBe('error');
    const p = plan(state(), { ...entry, role: 'Superuser' });
    expect(p.items[0]?.kind).toBe('error');
    expect(p.ok).toBe(false);
  });
  it('one bad entry blocks the whole plan (all-or-nothing)', () => {
    const p = planProvisioning(
      parseProvisionFile({ users: [entry, { ...entry, email: 'bob@example.ch', role: 'Nope' }] }).users,
      state(),
    );
    expect(p.ok).toBe(false);
  });
});
