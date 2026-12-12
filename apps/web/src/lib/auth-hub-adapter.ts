import type { Adapter, AdapterSession, AdapterUser } from 'next-auth/adapters';

/**
 * Auth.js adapter over the hub schema (T-1053 task 4). Intentionally NOT `@auth/drizzle-adapter`
 * (plan §2.2): `hub.user` has no `emailVerified`/`image`, and OQ-018 option A forbids the automatic
 * sign-up and linking that adapter performs, so those operations fail closed here.
 *
 * Session tokens arrive already hashed: wrap with `withHashedSessionTokens`.
 */
export class AuthSignupDisabledError extends Error {
  constructor(operation: string) {
    super(`Operation not allowed: ${operation} (only pre-existing users may sign in, OQ-018)`);
    this.name = 'AuthSignupDisabledError';
  }
}

interface StoredUser { id: string; email: string; name: string | null; avatarUrl: string | null }

export interface AdapterStore {
  findUserById(id: string): Promise<StoredUser | null>;
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUserIdByAccount(provider: string, providerAccountId: string): Promise<string | null>;
  createSessionRow(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
  getSessionAndUserByTokenHash(tokenHash: string): Promise<{ session: { userId: string; expiresAt: Date }; user: StoredUser } | null>;
  updateSessionExpiry(tokenHash: string, expiresAt: Date): Promise<boolean>;
  deleteSessionByTokenHash(tokenHash: string): Promise<void>;
}

// The IdP email is NOT proof of ownership (OQ-020), so it is never reported as verified.
const toAdapterUser = (u: StoredUser): AdapterUser => ({
  id: u.id, email: u.email, name: u.name, image: u.avatarUrl, emailVerified: null,
});

const toAdapterSession = (tokenHash: string, s: { userId: string; expiresAt: Date }): AdapterSession => ({
  sessionToken: tokenHash, userId: s.userId, expires: s.expiresAt,
});

export function createHubAdapter(store: AdapterStore): Adapter {
  return {
    createUser: async (): Promise<AdapterUser> => { throw new AuthSignupDisabledError('createUser'); },
    updateUser: async (): Promise<AdapterUser> => { throw new AuthSignupDisabledError('updateUser'); },
    linkAccount: async (): Promise<void> => { throw new AuthSignupDisabledError('linkAccount'); },

    getUser: async (id) => {
      const u = await store.findUserById(id);
      return u ? toAdapterUser(u) : null;
    },
    getUserByEmail: async (email) => {
      const u = await store.findUserByEmail(email);
      return u ? toAdapterUser(u) : null;
    },
    getUserByAccount: async ({ provider, providerAccountId }) => {
      const userId = await store.findUserIdByAccount(provider, providerAccountId);
      const u = userId ? await store.findUserById(userId) : null;
      return u ? toAdapterUser(u) : null;
    },

    createSession: async (session) => {
      await store.createSessionRow({ userId: session.userId, tokenHash: session.sessionToken, expiresAt: session.expires });
      return session;
    },
    getSessionAndUser: async (tokenHash) => {
      const found = await store.getSessionAndUserByTokenHash(tokenHash);
      return found ? { session: toAdapterSession(tokenHash, found.session), user: toAdapterUser(found.user) } : null;
    },
    updateSession: async (patch) => {
      if (patch.expires) {
        const ok = await store.updateSessionExpiry(patch.sessionToken, patch.expires);
        if (!ok) return null;
      }
      const found = await store.getSessionAndUserByTokenHash(patch.sessionToken);
      return found ? toAdapterSession(patch.sessionToken, found.session) : null;
    },
    deleteSession: async (tokenHash) => { await store.deleteSessionByTokenHash(tokenHash); },
  };
}
