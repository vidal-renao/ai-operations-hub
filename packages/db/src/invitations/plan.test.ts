import { describe, expect, it } from 'vitest';
import {
  InviteInputSchema, invitationState, permissionsCover, planInvite, planMemberChange, planRevoke,
  type Actor, type RoleRef,
} from './plan.js';

const owner: Actor = { permissions: ['*'] };
const admin: Actor = { permissions: ['platform.*', 'crm.*'] };
const userMgr: Actor = { permissions: ['platform.users.manage', 'crm.record.view'] };
const nobody: Actor = { permissions: ['crm.record.view'] };

const ownerRole: RoleRef = { id: 'r-owner', permissions: ['*'] };
const adminRole: RoleRef = { id: 'r-admin', permissions: ['platform.*', 'crm.*'] };
const viewerRole: RoleRef = { id: 'r-view', permissions: ['crm.record.view'] };

describe('permissionsCover (same semantics as hasPermission: *, domain.*, exact)', () => {
  it('* covers everything; domain.* covers its domain and exact keys', () => {
    expect(permissionsCover(['*'], ['*', 'platform.*', 'crm.record.view'])).toBe(true);
    expect(permissionsCover(['crm.*'], ['crm.record.view', 'crm.record.manage'])).toBe(true);
    expect(permissionsCover(['crm.*'], ['itsm.ticket.view'])).toBe(false);
  });
  it('an exact permission never covers a wildcard it is narrower than', () => {
    expect(permissionsCover(['platform.users.manage'], ['platform.*'])).toBe(false);
    expect(permissionsCover(['platform.*'], ['*'])).toBe(false);
    expect(permissionsCover(['crm.record.view'], ['crm.*'])).toBe(false);
  });
  it('an empty target is covered by anyone', () => {
    expect(permissionsCover([], [])).toBe(true);
  });
});

describe('InviteInputSchema', () => {
  const roleId = '11111111-1111-4111-8111-111111111111';
  it('normalises email and tid', () => {
    const r = InviteInputSchema.parse({ email: '  Ana@Example.CH ', roleId, expectedEntraTid: '8F6A2C1E-3B4D-4E5F-9A7B-1C2D3E4F5A6B' });
    expect(r.email).toBe('ana@example.ch');
    expect(r.expectedEntraTid).toBe('8f6a2c1e-3b4d-4e5f-9a7b-1c2d3e4f5a6b');
  });
  it('rejects bad email, non-uuid role, non-uuid tid (incl. "common") and unknown keys', () => {
    expect(() => InviteInputSchema.parse({ email: 'x', roleId })).toThrow();
    expect(() => InviteInputSchema.parse({ email: 'a@b.ch', roleId: 'nope' })).toThrow();
    expect(() => InviteInputSchema.parse({ email: 'a@b.ch', roleId, expectedEntraTid: 'common' })).toThrow();
    expect(() => InviteInputSchema.parse({ email: 'a@b.ch', roleId, status: 'accepted' })).toThrow();
  });
});

describe('planInvite', () => {
  const free = { hasActiveMembership: false, pendingInvitationExists: false, pendingCount: 0, createdLastMinute: 0 };
  const run = (over: Partial<Parameters<typeof planInvite>[0]> = {}) =>
    planInvite({ actor: owner, role: adminRole, tenant: free, maxPending: 100, maxPerMinute: 10, ...over });

  it('allows a manager to invite with a role they cover', () => {
    expect(run({ actor: admin, role: viewerRole }).ok).toBe(true);
  });
  it('FORBIDDEN without platform.users.manage', () => {
    expect(run({ actor: nobody, role: viewerRole })).toMatchObject({ ok: false, code: 'FORBIDDEN' });
  });
  it('NOT_FOUND when the role does not belong to this tenant (null)', () => {
    expect(run({ role: null })).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });
  it('FR-INV-10: no privilege escalation — an Admin cannot invite an Owner; only an Owner can', () => {
    expect(run({ actor: admin, role: ownerRole })).toMatchObject({ ok: false, code: 'FORBIDDEN', reason: 'role_exceeds_actor' });
    expect(run({ actor: owner, role: ownerRole }).ok).toBe(true);
  });
  it('FR-INV-10: a user manager cannot grant permissions they do not hold', () => {
    expect(run({ actor: userMgr, role: adminRole })).toMatchObject({ ok: false, code: 'FORBIDDEN' });
  });
  it('FR-INV-03: CONFLICT when the email already has an active membership in the tenant', () => {
    expect(run({ tenant: { ...free, hasActiveMembership: true } })).toMatchObject({ ok: false, code: 'CONFLICT', reason: 'already_member' });
  });
  it('FR-INV-02: CONFLICT when a pending invitation exists', () => {
    expect(run({ tenant: { ...free, pendingInvitationExists: true } })).toMatchObject({ ok: false, code: 'CONFLICT', reason: 'already_invited' });
  });
  it('NFR-INV-02: TOO_MANY_REQUESTS at the pending limit', () => {
    expect(run({ tenant: { ...free, pendingCount: 100 } })).toMatchObject({ ok: false, code: 'TOO_MANY_REQUESTS' });
    expect(run({ tenant: { ...free, pendingCount: 99 } }).ok).toBe(true);
  });
  it('NFR-INV-02: TOO_MANY_REQUESTS (rate_limit) when the tenant created too many invitations in the last minute', () => {
    expect(run({ tenant: { ...free, createdLastMinute: 10 } })).toMatchObject({ ok: false, code: 'TOO_MANY_REQUESTS', reason: 'rate_limit' });
    expect(run({ tenant: { ...free, createdLastMinute: 9 } }).ok).toBe(true);
  });
  it('permission is checked before anything about the tenant is revealed', () => {
    const r = run({ actor: nobody, tenant: { ...free, hasActiveMembership: true } });
    expect(r).toMatchObject({ ok: false, code: 'FORBIDDEN' });
  });
});

describe('planRevoke', () => {
  it('revokes a pending invitation within the actor reach', () => {
    expect(planRevoke({ actor: admin, invitation: { status: 'pending', rolePermissions: viewerRole.permissions } }).ok).toBe(true);
  });
  it('FORBIDDEN without permission; CONFLICT when not pending; FORBIDDEN for a role above the actor', () => {
    expect(planRevoke({ actor: nobody, invitation: { status: 'pending', rolePermissions: [] } })).toMatchObject({ code: 'FORBIDDEN' });
    expect(planRevoke({ actor: owner, invitation: { status: 'accepted', rolePermissions: [] } })).toMatchObject({ code: 'CONFLICT' });
    expect(planRevoke({ actor: admin, invitation: { status: 'pending', rolePermissions: ['*'] } })).toMatchObject({ code: 'FORBIDDEN' });
  });
  it('an invitation whose role was deleted can still be revoked by a manager', () => {
    expect(planRevoke({ actor: admin, invitation: { status: 'pending', rolePermissions: null } }).ok).toBe(true);
  });
});

describe('planMemberChange', () => {
  const member = (rolePermissions: string[], status = 'active') => ({ status, rolePermissions });
  const run = (over: Partial<Parameters<typeof planMemberChange>[0]>) =>
    planMemberChange({ actor: owner, target: member(['crm.record.view']), activeOwnerCount: 2, change: { type: 'suspend' }, ...over });

  it('suspends and reactivates with the right preconditions', () => {
    expect(run({ change: { type: 'suspend' } }).ok).toBe(true);
    expect(run({ target: member(['crm.record.view'], 'suspended'), change: { type: 'suspend' } })).toMatchObject({ code: 'CONFLICT', reason: 'not_active' });
    expect(run({ target: member(['crm.record.view'], 'suspended'), change: { type: 'reactivate' } }).ok).toBe(true);
    expect(run({ change: { type: 'reactivate' } })).toMatchObject({ code: 'CONFLICT', reason: 'not_suspended' });
  });
  it('FORBIDDEN without permission', () => {
    expect(run({ actor: nobody })).toMatchObject({ code: 'FORBIDDEN' });
  });
  it('FR-INV-10: an Admin cannot touch an Owner (suspend, change role, reactivate)', () => {
    for (const change of [{ type: 'suspend' }, { type: 'reactivate' }, { type: 'set_role', role: viewerRole }] as const) {
      expect(run({ actor: admin, target: member(['*'], change.type === 'reactivate' ? 'suspended' : 'active'), change })).toMatchObject({ ok: false, code: 'FORBIDDEN', reason: 'target_exceeds_actor' });
    }
  });
  it('FR-INV-10: an Admin cannot promote anyone to Owner', () => {
    expect(run({ actor: admin, change: { type: 'set_role', role: ownerRole } })).toMatchObject({ code: 'FORBIDDEN', reason: 'role_exceeds_actor' });
  });
  it('set_role: NOT_FOUND for a role of another tenant, CONFLICT when unchanged-by-permissions is not used (same role id)', () => {
    expect(run({ change: { type: 'set_role', role: null } })).toMatchObject({ code: 'NOT_FOUND' });
    expect(run({ target: { ...member(['crm.record.view']), roleId: 'r-view' }, change: { type: 'set_role', role: viewerRole } })).toMatchObject({ code: 'CONFLICT', reason: 'unchanged' });
  });
  it('FR-INV-09: the last active Owner cannot be demoted, suspended or have the role removed', () => {
    const lastOwner = member(['*']);
    expect(run({ target: lastOwner, activeOwnerCount: 1, change: { type: 'suspend' } })).toMatchObject({ code: 'PRECONDITION_FAILED', reason: 'last_owner' });
    expect(run({ target: lastOwner, activeOwnerCount: 1, change: { type: 'set_role', role: adminRole } })).toMatchObject({ code: 'PRECONDITION_FAILED', reason: 'last_owner' });
  });
  it('FR-INV-09: with another active Owner the change is allowed; Owner → Owner is not a demotion', () => {
    expect(run({ target: member(['*']), activeOwnerCount: 2, change: { type: 'suspend' } }).ok).toBe(true);
    expect(run({ target: { ...member(['*']), roleId: 'other-owner-like' }, activeOwnerCount: 1, change: { type: 'set_role', role: ownerRole } }).ok).toBe(true);
  });
  it('a suspended Owner does not count as active and may be reactivated', () => {
    expect(run({ target: member(['*'], 'suspended'), activeOwnerCount: 1, change: { type: 'reactivate' } }).ok).toBe(true);
  });
});

describe('invitationState (lazy expiry)', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  it('pending and future → usable; pending and at/past expiry → expired', () => {
    expect(invitationState({ status: 'pending', expiresAt: new Date('2026-12-12T00:00:00Z') }, now)).toBe('usable');
    expect(invitationState({ status: 'pending', expiresAt: now }, now)).toBe('expired');
    expect(invitationState({ status: 'pending', expiresAt: new Date('2026-12-10T00:00:00Z') }, now)).toBe('expired');
  });
  it('closed statuses are reported as they are', () => {
    expect(invitationState({ status: 'revoked', expiresAt: new Date('2027-01-01') }, now)).toBe('revoked');
    expect(invitationState({ status: 'accepted', expiresAt: new Date('2027-01-01') }, now)).toBe('accepted');
    expect(invitationState({ status: 'expired', expiresAt: new Date('2027-01-01') }, now)).toBe('expired');
  });
});
