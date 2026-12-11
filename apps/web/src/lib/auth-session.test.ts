import { describe, expect, it } from 'vitest';
import { hashSessionToken } from './auth-session-token.js';
import { parseAuthMode, parseSessionCookie, resolveSession } from './auth-session.js';
import type { SessionStore } from './auth-session.js';

const NOW = new Date('2026-12-11T12:00:00Z');
const FUTURE = new Date('2026-12-12T12:00:00Z');
const PAST = new Date('2026-12-10T12:00:00Z');

const USER_A = 'user-a';
const TENANT_A = { slug: 'tenant-a', id: 'tid-a' };
const TENANT_B = { slug: 'tenant-b', id: 'tid-b' };

/** Fake store: user A is a member of tenant A only (role Agent), session valid until FUTURE. */
function store(overrides: Partial<SessionStore> = {}): SessionStore {
  return {
    findSession: async (hash) => (hash === hashSessionToken('good') ? { userId: USER_A, expiresAt: FUTURE } : null),
    findTenantId: async (slug) => ([TENANT_A, TENANT_B].find((t) => t.slug === slug)?.id ?? null),
    findMemberPermissions: async (tenantId, userId) =>
      tenantId === TENANT_A.id && userId === USER_A ? ['itsm.ticket.view'] : null,
    ...overrides,
  };
}
const base = { mode: 'entra' as const, store: store(), now: NOW };

describe('parseAuthMode (OQ-019)', () => {
  it('defaults to demo when unset or empty', () => {
    expect(parseAuthMode(undefined)).toBe('demo');
    expect(parseAuthMode('')).toBe('demo');
  });
  it('accepts demo and entra', () => {
    expect(parseAuthMode('demo')).toBe('demo');
    expect(parseAuthMode('entra')).toBe('entra');
  });
  it('fails loudly on any other value instead of silently falling back', () => {
    expect(() => parseAuthMode('ENTRA')).toThrow(/AUTH_MODE/);
    expect(() => parseAuthMode('off')).toThrow(/AUTH_MODE/);
  });
});

describe('parseSessionCookie', () => {
  it('reads the plain and the __Secure- Auth.js cookie names', () => {
    expect(parseSessionCookie('a=1; authjs.session-token=tok1; b=2')).toBe('tok1');
    expect(parseSessionCookie('__Secure-authjs.session-token=tok2')).toBe('tok2');
  });
  it('returns undefined without a cookie or when the cookie is empty', () => {
    expect(parseSessionCookie(null)).toBeUndefined();
    expect(parseSessionCookie('a=1')).toBeUndefined();
    expect(parseSessionCookie('authjs.session-token=')).toBeUndefined();
  });
});

describe('resolveSession — demo mode (unchanged behaviour)', () => {
  it('returns the demo owner with every permission and never touches the store', async () => {
    const boom: SessionStore = {
      findSession: () => { throw new Error('store must not be used'); },
      findTenantId: () => { throw new Error('store must not be used'); },
      findMemberPermissions: () => { throw new Error('store must not be used'); },
    };
    const s = await resolveSession({ mode: 'demo', store: boom, now: NOW, tenantSlug: 'any' });
    expect(s).toEqual({ actorId: 'demo-user', permissions: ['*'], tenantSlug: 'any', authenticated: true, member: true });
  });
});

describe('resolveSession — entra mode (spec 0009 tests)', () => {
  it('valid session + membership → real user id and role permissions', async () => {
    const s = await resolveSession({ ...base, sessionToken: 'good', tenantSlug: 'tenant-a' });
    expect(s).toEqual({ actorId: USER_A, permissions: ['itsm.ticket.view'], tenantSlug: 'tenant-a', authenticated: true, member: true });
  });

  it('no cookie → unauthenticated, no permissions, never ["*"]', async () => {
    const s = await resolveSession({ ...base, tenantSlug: 'tenant-a' });
    expect(s.authenticated).toBe(false);
    expect(s.member).toBe(false);
    expect(s.permissions).toEqual([]);
  });

  it('unknown token → unauthenticated', async () => {
    const s = await resolveSession({ ...base, sessionToken: 'forged', tenantSlug: 'tenant-a' });
    expect(s.authenticated).toBe(false);
    expect(s.permissions).toEqual([]);
  });

  it('expired session → unauthenticated (no fallback to ["*"])', async () => {
    const expired = store({ findSession: async () => ({ userId: USER_A, expiresAt: PAST }) });
    const s = await resolveSession({ ...base, store: expired, sessionToken: 'good', tenantSlug: 'tenant-a' });
    expect(s.authenticated).toBe(false);
    expect(s.permissions).toEqual([]);
  });

  it('a session that expires exactly now is expired', async () => {
    const edge = store({ findSession: async () => ({ userId: USER_A, expiresAt: NOW }) });
    expect((await resolveSession({ ...base, store: edge, sessionToken: 'good', tenantSlug: 'tenant-a' })).authenticated).toBe(false);
  });

  it('CROSS-TENANT: member of A asking for B → authenticated but not a member, no permissions', async () => {
    const s = await resolveSession({ ...base, sessionToken: 'good', tenantSlug: 'tenant-b' });
    expect(s).toMatchObject({ authenticated: true, member: false, permissions: [] });
  });

  it('unknown tenant slug is indistinguishable from a tenant without membership', async () => {
    const unknown = await resolveSession({ ...base, sessionToken: 'good', tenantSlug: 'nope' });
    const foreign = await resolveSession({ ...base, sessionToken: 'good', tenantSlug: 'tenant-b' });
    expect(unknown).toEqual({ ...foreign, tenantSlug: 'nope' });
  });

  it('membership without a role → empty permissions but still a member of the tenant', async () => {
    const noRole = store({ findMemberPermissions: async () => [] });
    const s = await resolveSession({ ...base, store: noRole, sessionToken: 'good', tenantSlug: 'tenant-a' });
    expect(s).toMatchObject({ authenticated: true, member: true, permissions: [] });
  });

  it('authenticated user with no tenant requested → no tenant resolvable, no permissions', async () => {
    const s = await resolveSession({ ...base, sessionToken: 'good' });
    expect(s).toMatchObject({ actorId: USER_A, authenticated: true, member: false, permissions: [] });
    expect(s.tenantSlug).toBeUndefined();
  });

  it('the store is queried with the HASH of the cookie token, never the plaintext', async () => {
    const seen: string[] = [];
    const spy = store({ findSession: async (h) => { seen.push(h); return null; } });
    await resolveSession({ ...base, store: spy, sessionToken: 'good', tenantSlug: 'tenant-a' });
    expect(seen).toEqual([hashSessionToken('good')]);
  });
});
