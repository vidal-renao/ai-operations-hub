import { describe, expect, it } from 'vitest';
import { hashSessionToken } from './auth-session-token.js';
import { withHashedSessionTokens } from './auth-adapter.js';
import { AuthSignupDisabledError, createHubAdapter } from './auth-hub-adapter.js';
import type { AdapterStore } from './auth-hub-adapter.js';

const USER = { id: 'u1', email: 'ana@example.ch', name: 'Ana', avatarUrl: null };

function store(): AdapterStore & { rows: Map<string, { userId: string; expiresAt: Date }> } {
  const rows = new Map<string, { userId: string; expiresAt: Date }>();
  return {
    rows,
    findUserById: async (id) => (id === USER.id ? USER : null),
    findUserByEmail: async (e) => (e === USER.email ? USER : null),
    findUserIdByAccount: async (p, id) => (p === 'microsoft-entra-id' && id === 'sub-1' ? USER.id : null),
    createSessionRow: async ({ tokenHash, userId, expiresAt }) => { rows.set(tokenHash, { userId, expiresAt }); },
    getSessionAndUserByTokenHash: async (h) => { const s = rows.get(h); return s ? { session: s, user: USER } : null; },
    updateSessionExpiry: async (h, expiresAt) => { const s = rows.get(h); if (!s) return false; rows.set(h, { ...s, expiresAt }); return true; },
    deleteSessionByTokenHash: async (h) => { rows.delete(h); },
  };
}

describe('hub Auth.js adapter (OQ-018 A: no automatic sign-up)', () => {
  it('refuses to create users, update users or link accounts (fail closed)', async () => {
    const a = createHubAdapter(store());
    await expect(a.createUser!({ id: 'x', email: 'new@x.ch', emailVerified: null })).rejects.toBeInstanceOf(AuthSignupDisabledError);
    await expect(a.updateUser!({ id: 'u1' })).rejects.toBeInstanceOf(AuthSignupDisabledError);
    await expect(a.linkAccount!({ userId: 'u1', type: 'oidc', provider: 'p', providerAccountId: 'x' })).rejects.toBeInstanceOf(AuthSignupDisabledError);
  });

  it('maps hub users to Auth.js users (emailVerified is always null: the IdP email is not trusted)', async () => {
    const a = createHubAdapter(store());
    expect(await a.getUser!('u1')).toEqual({ id: 'u1', email: 'ana@example.ch', name: 'Ana', image: null, emailVerified: null });
    expect(await a.getUser!('nope')).toBeNull();
    expect((await a.getUserByEmail!('ana@example.ch'))?.id).toBe('u1');
  });

  it('finds the user of a linked account and nothing for an unlinked one', async () => {
    const a = createHubAdapter(store());
    expect((await a.getUserByAccount!({ provider: 'microsoft-entra-id', providerAccountId: 'sub-1' }))?.id).toBe('u1');
    expect(await a.getUserByAccount!({ provider: 'microsoft-entra-id', providerAccountId: 'other' })).toBeNull();
  });

  it('wrapped with hashing: sessions are stored by hash and round-trip with the plaintext token', async () => {
    const s = store();
    const a = withHashedSessionTokens(createHubAdapter(s));
    const expires = new Date('2031-01-01T00:00:00Z');
    const created = await a.createSession!({ sessionToken: 'plain', userId: 'u1', expires });
    expect(created.sessionToken).toBe('plain');
    expect([...s.rows.keys()]).toEqual([hashSessionToken('plain')]);
    const found = await a.getSessionAndUser!('plain');
    expect(found?.session).toMatchObject({ sessionToken: 'plain', userId: 'u1', expires });
    expect(found?.user.id).toBe('u1');
    const later = new Date('2032-01-01T00:00:00Z');
    expect((await a.updateSession!({ sessionToken: 'plain', expires: later }))?.expires).toEqual(later);
    await a.deleteSession!('plain');
    expect(s.rows.size).toBe(0);
  });

  it('updating an unknown session returns null', async () => {
    const a = createHubAdapter(store());
    expect(await a.updateSession!({ sessionToken: 'nope', expires: new Date() })).toBeNull();
  });
});
