import type { Adapter, AdapterSession, AdapterUser } from 'next-auth/adapters';
import { describe, expect, it } from 'vitest';
import { hashSessionToken } from './auth-session-token.js';
import { withHashedSessionTokens } from './auth-adapter.js';

const USER: AdapterUser = { id: 'u1', email: 'a@b.ch', emailVerified: null };
const EXPIRES = new Date('2030-01-01T00:00:00Z');

/** Minimal in-memory adapter: stores exactly what it is given (like the DB would). */
function memoryAdapter(): Adapter & { rows: Map<string, AdapterSession> } {
  const rows = new Map<string, AdapterSession>();
  return {
    rows,
    createSession: async (s) => { rows.set(s.sessionToken, s); return s; },
    getSessionAndUser: async (token) => {
      const session = rows.get(token);
      return session ? { session, user: USER } : null;
    },
    updateSession: async (s) => {
      const prev = rows.get(s.sessionToken);
      if (!prev) return null;
      const next = { ...prev, ...s };
      rows.set(s.sessionToken, next);
      return next;
    },
    deleteSession: async (token) => { rows.delete(token); },
  };
}

describe('withHashedSessionTokens (T-1053 decision 6)', () => {
  it('stores only the hash, never the plaintext token, and returns the plaintext to the caller', async () => {
    const inner = memoryAdapter();
    const a = withHashedSessionTokens(inner);
    const created = await a.createSession?.({ sessionToken: 'plain-1', userId: 'u1', expires: EXPIRES });
    expect(created?.sessionToken).toBe('plain-1');
    expect([...inner.rows.keys()]).toEqual([hashSessionToken('plain-1')]);
    expect(inner.rows.has('plain-1')).toBe(false);
  });

  it('looks sessions up by hash and hands the plaintext token back', async () => {
    const a = withHashedSessionTokens(memoryAdapter());
    await a.createSession?.({ sessionToken: 'plain-2', userId: 'u1', expires: EXPIRES });
    const found = await a.getSessionAndUser?.('plain-2');
    expect(found?.session.sessionToken).toBe('plain-2');
    expect(found?.user.id).toBe('u1');
  });

  it('does not find a session when the stored hash itself is presented as the token', async () => {
    const a = withHashedSessionTokens(memoryAdapter());
    await a.createSession?.({ sessionToken: 'plain-3', userId: 'u1', expires: EXPIRES });
    expect(await a.getSessionAndUser?.(hashSessionToken('plain-3'))).toBeNull();
  });

  it('updates and deletes through the hash', async () => {
    const inner = memoryAdapter();
    const a = withHashedSessionTokens(inner);
    await a.createSession?.({ sessionToken: 'plain-4', userId: 'u1', expires: EXPIRES });
    const later = new Date('2031-01-01T00:00:00Z');
    const updated = await a.updateSession?.({ sessionToken: 'plain-4', expires: later });
    expect(updated?.sessionToken).toBe('plain-4');
    expect(inner.rows.get(hashSessionToken('plain-4'))?.expires).toEqual(later);
    await a.deleteSession?.('plain-4');
    expect(inner.rows.size).toBe(0);
  });

  it('returns null when updating an unknown session', async () => {
    const a = withHashedSessionTokens(memoryAdapter());
    expect(await a.updateSession?.({ sessionToken: 'nope' })).toBeNull();
  });
});
