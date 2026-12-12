import { describe, expect, it } from 'vitest';
import {
  CreateRoleInputSchema, UpdateRoleInputSchema, planCreateRole, planDeleteRole, planUpdateRole, validatePermissions,
  type RoleSnapshot,
} from './plan.js';

const CATALOG = [
  'platform.dashboard.view', 'platform.billing.manage', 'platform.users.manage', 'platform.admin',
  'crm.record.view', 'crm.record.manage', 'itsm.ticket.view', 'itsm.ticket.edit',
] as const;

const owner = { permissions: ['*'] };
const admin = { permissions: ['platform.dashboard.view', 'platform.users.manage', 'crm.*', 'itsm.*'] }; // no billing
const nobody = { permissions: ['crm.record.view'] };

const role = (over: Partial<RoleSnapshot> = {}): RoleSnapshot => ({
  id: 'r1', name: 'Support', permissions: ['crm.record.view'], version: '2026-12-11 10:00:00.123456+00', ...over,
});
const ok = { ok: true } as const;
const denied = (code: string, reason: string) => ({ ok: false, code, reason });

describe('schemas (boundary)', () => {
  it('name is trimmed, 1–60 chars, no control characters', () => {
    expect(CreateRoleInputSchema.parse({ name: '  Support  ', permissions: [] }).name).toBe('Support');
    for (const name of ['', '   ', 'x'.repeat(61), 'a\u0000b', 'a\nb']) {
      expect(CreateRoleInputSchema.safeParse({ name, permissions: [] }).success, JSON.stringify(name)).toBe(false);
    }
  });
  it('permissions: array of ≤ 100 keys of the allowed shape', () => {
    expect(CreateRoleInputSchema.safeParse({ name: 'a', permissions: Array.from({ length: 101 }, (_, i) => `a.b${i}`) }).success).toBe(false);
    expect(CreateRoleInputSchema.safeParse({ name: 'a', permissions: ['Crm Record'] }).success).toBe(false);
    expect(CreateRoleInputSchema.safeParse({ name: 'a', permissions: ['crm.*'] }).success).toBe(true);
  });
  it('is strict (no tenantId / id smuggled in)', () => {
    expect(CreateRoleInputSchema.safeParse({ name: 'a', permissions: [], tenantId: 'x' }).success).toBe(false);
    expect(UpdateRoleInputSchema.safeParse({ version: 'v', id: 'x' }).success).toBe(false);
  });
  it('update needs the version and at least one change field', () => {
    expect(UpdateRoleInputSchema.safeParse({ name: 'a' }).success).toBe(false);
    expect(UpdateRoleInputSchema.safeParse({ version: 'v' }).success).toBe(false);
    expect(UpdateRoleInputSchema.safeParse({ version: 'v', name: 'a' }).success).toBe(true);
    expect(UpdateRoleInputSchema.safeParse({ version: 'v', permissions: [] }).success).toBe(true);
  });
});

describe('validatePermissions (FR-ROL-05)', () => {
  it('accepts catalog keys and domain wildcards of catalog domains', () => {
    expect(validatePermissions(['crm.record.view', 'platform.*'], CATALOG)).toBeNull();
    expect(validatePermissions([], CATALOG)).toBeNull();
  });
  it('rejects the global wildcard', () => {
    expect(validatePermissions(['*'], CATALOG)).toBe('wildcard_not_allowed');
  });
  it('rejects unknown keys and unknown domain wildcards', () => {
    expect(validatePermissions(['crm.record.delete'], CATALOG)).toBe('unknown_permission');
    expect(validatePermissions(['hotel.*'], CATALOG)).toBe('unknown_permission');
    expect(validatePermissions(['platform.users.*'], CATALOG)).toBe('unknown_permission');
  });
  it('rejects duplicates', () => {
    expect(validatePermissions(['crm.*', 'crm.*'], CATALOG)).toBe('duplicate_permission');
  });
  it('keys already held by the role are tolerated even if obsolete (can be removed, not re-added)', () => {
    expect(validatePermissions(['legacy.thing'], CATALOG)).toBe('unknown_permission');
    expect(validatePermissions(['legacy.thing'], CATALOG, ['legacy.thing'])).toBeNull();
  });
});

describe('planCreateRole (FR-ROL-01/04/05, name uniqueness)', () => {
  const base = { catalogKeys: CATALOG, existingNames: ['owner', 'support'] };
  it('allows a role within the actor permissions', () => {
    expect(planCreateRole({ actor: admin, name: 'Helpdesk', permissions: ['crm.record.view', 'itsm.ticket.view'], ...base })).toEqual(ok);
    expect(planCreateRole({ actor: owner, name: 'Empty', permissions: [], ...base })).toEqual(ok);
  });
  it('requires platform.users.manage first (before revealing anything)', () => {
    expect(planCreateRole({ actor: nobody, name: 'Support', permissions: ['*'], ...base })).toEqual(denied('FORBIDDEN', 'missing_permission'));
  });
  it('rejects invalid permissions as BAD_REQUEST', () => {
    expect(planCreateRole({ actor: owner, name: 'X', permissions: ['*'], ...base })).toEqual(denied('BAD_REQUEST', 'wildcard_not_allowed'));
    expect(planCreateRole({ actor: owner, name: 'X', permissions: ['nope.x'], ...base })).toEqual(denied('BAD_REQUEST', 'unknown_permission'));
  });
  it('FR-ROL-04: cannot grant what the actor does not hold', () => {
    expect(planCreateRole({ actor: admin, name: 'Billing', permissions: ['platform.billing.manage'], ...base })).toEqual(denied('FORBIDDEN', 'permission_exceeds_actor'));
    expect(planCreateRole({ actor: admin, name: 'All platform', permissions: ['platform.*'], ...base })).toEqual(denied('FORBIDDEN', 'permission_exceeds_actor'));
  });
  it('name taken is case-insensitive', () => {
    expect(planCreateRole({ actor: owner, name: 'SUPPORT', permissions: [], ...base })).toEqual(denied('CONFLICT', 'name_taken'));
    expect(planCreateRole({ actor: owner, name: ' owner ', permissions: [], ...base })).toEqual(denied('CONFLICT', 'name_taken'));
  });
});

describe('planUpdateRole', () => {
  const base = { catalogKeys: CATALOG, otherNames: ['owner', 'agent'], actorHoldsRole: false };
  const edit = (over: object, actor = admin, r: RoleSnapshot | null = role()) =>
    planUpdateRole({ actor, role: r, input: { version: role().version, ...over }, ...base });

  it('allows a permitted change', () => {
    expect(edit({ permissions: ['crm.record.view', 'crm.record.manage'] })).toEqual(ok);
    expect(edit({ name: 'Support L2' })).toEqual(ok);
  });
  it('FR-ROL-08: needs platform.users.manage; unknown role is NOT_FOUND', () => {
    expect(edit({ name: 'x' }, nobody)).toEqual(denied('FORBIDDEN', 'missing_permission'));
    expect(edit({ name: 'x' }, admin, null)).toEqual(denied('NOT_FOUND', 'role_not_found'));
  });
  it('FR-ROL-03: a role holding * is protected for everyone, Owner included', () => {
    const ownerRole = role({ name: 'Owner', permissions: ['*'] });
    expect(edit({ name: 'Boss' }, owner, ownerRole)).toEqual(denied('FORBIDDEN', 'owner_role_protected'));
    expect(edit({ permissions: [] }, admin, ownerRole)).toEqual(denied('FORBIDDEN', 'owner_role_protected'));
  });
  it('FR-ROL-04: cannot edit a role stronger than the actor', () => {
    const billing = role({ permissions: ['platform.billing.manage'] });
    expect(edit({ name: 'x' }, admin, billing)).toEqual(denied('FORBIDDEN', 'role_exceeds_actor'));
  });
  it('FR-ROL-04: cannot ADD a permission the actor lacks (keeping existing ones is fine)', () => {
    expect(edit({ permissions: ['crm.record.view', 'platform.billing.manage'] })).toEqual(denied('FORBIDDEN', 'permission_exceeds_actor'));
    const wide = role({ permissions: ['crm.*', 'itsm.ticket.view'] });
    expect(edit({ permissions: ['crm.*'] }, admin, wide)).toEqual(ok); // removing is fine
  });
  it('FR-ROL-10: a stale version is rejected before anything else changes', () => {
    expect(edit({ name: 'x', version: 'old' })).toEqual(denied('CONFLICT', 'stale_role'));
  });
  it('FR-ROL-05 applies on update; obsolete keys already in the role may stay', () => {
    expect(edit({ permissions: ['crm.record.delete'] })).toEqual(denied('BAD_REQUEST', 'unknown_permission'));
    const legacy = role({ permissions: ['crm.*'] });
    expect(edit({ permissions: ['crm.*', 'crm.record.view'] }, admin, legacy)).toEqual(ok);
    const old = role({ permissions: ['legacy.thing'] });
    expect(planUpdateRole({ actor: owner, role: old, input: { version: old.version, permissions: [] }, ...base })).toEqual(ok);
  });
  it('rename collides with another role (case-insensitive) but not with itself', () => {
    expect(edit({ name: 'AGENT' })).toEqual(denied('CONFLICT', 'name_taken'));
    expect(edit({ name: 'support' })).toEqual(ok); // same role, case change only
  });
  it('FR-ROL-07: an actor who holds the role cannot drop platform.users.manage from it', () => {
    const mine = role({ permissions: ['platform.users.manage', 'crm.record.view'] });
    const input = { permissions: ['crm.record.view'] };
    expect(planUpdateRole({ actor: admin, role: mine, input: { version: mine.version, ...input }, ...base, actorHoldsRole: true }))
      .toEqual(denied('PRECONDITION_FAILED', 'self_lockout'));
    expect(planUpdateRole({ actor: admin, role: mine, input: { version: mine.version, ...input }, ...base, actorHoldsRole: false })).toEqual(ok);
    // replacing it with the domain wildcard still grants the capability
    expect(planUpdateRole({ actor: admin, role: mine, input: { version: mine.version, permissions: ['platform.*'] }, ...base, actorHoldsRole: true }))
      .toEqual(denied('FORBIDDEN', 'permission_exceeds_actor'));
  });
  it('a no-op edit is rejected as unchanged', () => {
    expect(edit({ name: 'Support', permissions: ['crm.record.view'] })).toEqual(denied('CONFLICT', 'unchanged'));
  });
});

describe('planDeleteRole (FR-ROL-03/06/09)', () => {
  const free = { members: 0, pendingInvitations: 0 };
  it('deletes an unused role within the actor permissions', () => {
    expect(planDeleteRole({ actor: admin, role: role(), usage: free })).toEqual(ok);
  });
  it('FR-ROL-06: blocked while members or pending invitations use it', () => {
    expect(planDeleteRole({ actor: admin, role: role(), usage: { members: 1, pendingInvitations: 0 } })).toEqual(denied('CONFLICT', 'role_in_use'));
    expect(planDeleteRole({ actor: admin, role: role(), usage: { members: 0, pendingInvitations: 2 } })).toEqual(denied('CONFLICT', 'role_in_use'));
  });
  it('permission, existence, Owner protection and no-escalation come first', () => {
    expect(planDeleteRole({ actor: nobody, role: role(), usage: free })).toEqual(denied('FORBIDDEN', 'missing_permission'));
    expect(planDeleteRole({ actor: admin, role: null, usage: free })).toEqual(denied('NOT_FOUND', 'role_not_found'));
    expect(planDeleteRole({ actor: owner, role: role({ permissions: ['*'] }), usage: free })).toEqual(denied('FORBIDDEN', 'owner_role_protected'));
    expect(planDeleteRole({ actor: admin, role: role({ permissions: ['platform.billing.manage'] }), usage: free })).toEqual(denied('FORBIDDEN', 'role_exceeds_actor'));
  });
});
