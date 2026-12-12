import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INVITATION_MAX_PENDING, DEFAULT_INVITATION_TTL_DAYS, UpdateInvitationPolicyInputSchema, UpdateOrgNameInputSchema,
  planUpdateInvitationPolicy, planUpdateOrgName,
} from './plan.js';

const admin = { userId: 'u1', permissions: ['platform.admin'] as readonly string[] };
const adminAndUsers = { userId: 'u1', permissions: ['platform.admin', 'platform.users.manage'] as readonly string[] };
const owner = { userId: 'u1', permissions: ['*'] as readonly string[] };
const platformAll = { userId: 'u1', permissions: ['platform.*'] as readonly string[] };
const usersOnly = { userId: 'u1', permissions: ['platform.users.manage'] as readonly string[] };
const viewer = { userId: 'u1', permissions: ['itsm.ticket.view'] as readonly string[] };

describe('defaults', () => {
  it('match the previous hard-coded policy', () => {
    expect(DEFAULT_INVITATION_TTL_DAYS).toBe(14);
    expect(DEFAULT_INVITATION_MAX_PENDING).toBe(100);
  });
});

describe('UpdateOrgNameInputSchema (FR-ORG-01)', () => {
  const ok = { name: 'Acme AG', expectedName: 'Acme' };
  it('trims and accepts 1–80 characters', () => {
    expect(UpdateOrgNameInputSchema.parse({ ...ok, name: '  Acme AG  ' }).name).toBe('Acme AG');
    expect(UpdateOrgNameInputSchema.safeParse({ ...ok, name: 'x'.repeat(80) }).success).toBe(true);
  });
  it.each([['empty', ''], ['spaces only', '   '], ['81 chars', 'x'.repeat(81)], ['control char', 'a\u0000b'], ['newline', 'a\nb']])('rejects %s', (_l, name) => {
    expect(UpdateOrgNameInputSchema.safeParse({ ...ok, name }).success).toBe(false);
  });
  it('rejects unknown keys (FR-ORG-02: slug/region/plan cannot be sent)', () => {
    for (const extra of ['slug', 'region', 'plan', 'status', 'industry', 'activeModules']) {
      expect(UpdateOrgNameInputSchema.safeParse({ ...ok, [extra]: 'x' }).success, extra).toBe(false);
    }
  });
});

describe('UpdateInvitationPolicyInputSchema (FR-ORG-03)', () => {
  const ok = { ttlDays: 7, maxPending: 50, version: 'none' };
  it('accepts the boundaries', () => {
    for (const v of [{ ttlDays: 1, maxPending: 1 }, { ttlDays: 30, maxPending: 500 }]) {
      expect(UpdateInvitationPolicyInputSchema.safeParse({ ...ok, ...v }).success).toBe(true);
    }
  });
  it.each([[{ ttlDays: 0 }], [{ ttlDays: 31 }], [{ ttlDays: 1.5 }], [{ maxPending: 0 }], [{ maxPending: 501 }], [{ maxPending: -1 }], [{ ttlDays: '7' }], [{ version: '' }], [{ role: 'x' }]])('rejects %j', (bad) => {
    expect(UpdateInvitationPolicyInputSchema.safeParse({ ...ok, ...bad }).success).toBe(false);
  });
});

describe('planUpdateOrgName', () => {
  const ctx = { actor: admin, currentName: 'Acme', expectedName: 'Acme', newName: 'Acme AG' };
  it('allows platform.admin, platform.* and *', () => {
    for (const actor of [admin, platformAll, owner]) expect(planUpdateOrgName({ ...ctx, actor }).ok).toBe(true);
  });
  it('denies without platform.admin before anything else', () => {
    for (const actor of [viewer, usersOnly]) {
      const d = planUpdateOrgName({ ...ctx, actor, currentName: 'Other' });
      expect(d).toMatchObject({ ok: false, code: 'FORBIDDEN', reason: 'missing_permission' });
    }
  });
  it('denies a stale edit (someone renamed meanwhile)', () => {
    expect(planUpdateOrgName({ ...ctx, currentName: 'Acme Corp' })).toMatchObject({ ok: false, code: 'CONFLICT', reason: 'stale_settings' });
  });
  it('denies a no-op', () => {
    expect(planUpdateOrgName({ ...ctx, newName: 'Acme' })).toMatchObject({ ok: false, code: 'CONFLICT', reason: 'unchanged' });
  });
});

describe('planUpdateInvitationPolicy (OQ-037 A: needs BOTH permissions)', () => {
  const ctx = {
    actor: adminAndUsers, currentVersion: 'v1', version: 'v1',
    current: { ttlDays: 14, maxPending: 100 }, next: { ttlDays: 7, maxPending: 100 },
  };
  it('allows an actor holding both, and * and platform.*', () => {
    for (const actor of [adminAndUsers, owner, platformAll]) expect(planUpdateInvitationPolicy({ ...ctx, actor }).ok).toBe(true);
  });
  it('denies an actor with only one of the two permissions', () => {
    for (const actor of [admin, usersOnly, viewer]) {
      expect(planUpdateInvitationPolicy({ ...ctx, actor })).toMatchObject({ ok: false, code: 'FORBIDDEN', reason: 'missing_permission' });
    }
  });
  it('denies a stale version', () => {
    expect(planUpdateInvitationPolicy({ ...ctx, currentVersion: 'v2' })).toMatchObject({ ok: false, code: 'CONFLICT', reason: 'stale_settings' });
  });
  it('denies a no-op', () => {
    expect(planUpdateInvitationPolicy({ ...ctx, next: { ttlDays: 14, maxPending: 100 } })).toMatchObject({ ok: false, code: 'CONFLICT', reason: 'unchanged' });
  });
  it('allows lowering the limit below the current number of pending invitations (only new ones are blocked)', () => {
    expect(planUpdateInvitationPolicy({ ...ctx, next: { ttlDays: 14, maxPending: 1 } }).ok).toBe(true);
  });
});
