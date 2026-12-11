import type { Adapter, AdapterSession } from 'next-auth/adapters';
import { hashSessionToken } from './auth-session-token.js';

/**
 * Wraps an Auth.js adapter so `hub.session.session_token` only ever holds a SHA-256 digest
 * (T-1053 decision 6, risk R7). Callers (Auth.js) keep seeing the plaintext token; the inner
 * adapter and the database never do.
 */
export function withHashedSessionTokens(inner: Adapter): Adapter {
  const withPlainToken = (row: AdapterSession, plain: string): AdapterSession => ({ ...row, sessionToken: plain });
  const wrapped: Adapter = { ...inner };

  const { createSession, getSessionAndUser, updateSession, deleteSession } = inner;

  if (createSession) {
    wrapped.createSession = async (session) =>
      withPlainToken(await createSession({ ...session, sessionToken: hashSessionToken(session.sessionToken) }), session.sessionToken);
  }
  if (getSessionAndUser) {
    wrapped.getSessionAndUser = async (token) => {
      const found = await getSessionAndUser(hashSessionToken(token));
      return found ? { ...found, session: withPlainToken(found.session, token) } : null;
    };
  }
  if (updateSession) {
    wrapped.updateSession = async (session) => {
      const row = await updateSession({ ...session, sessionToken: hashSessionToken(session.sessionToken) });
      return row ? withPlainToken(row, session.sessionToken) : null;
    };
  }
  if (deleteSession) {
    wrapped.deleteSession = (token) => deleteSession(hashSessionToken(token));
  }
  return wrapped;
}
