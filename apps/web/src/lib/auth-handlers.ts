import type { NextRequest } from 'next/server';
import NextAuth from 'next-auth';
import MicrosoftEntraID from 'next-auth/providers/microsoft-entra-id';
import {
  acceptInvitationsForSignIn, createSessionRow, deleteSessionByTokenHash, findUserByEmail, findUserById, findUserIdByAccount,
  getSessionAndUserByTokenHash, hasAnyActiveMembership, hasLinkedIdentity, linkIdentity, updateSessionExpiry,
} from '@hub/db';
import { withHashedSessionTokens } from './auth-adapter';
import { loadAuthConfig } from './auth-config';
import { createHubAdapter } from './auth-hub-adapter';
import { decideSignIn, LOGIN_PATH, signInCallbackResult } from './auth-signin';
import { logWarn } from './log';

/**
 * Auth.js wiring (T-1053 task 4). Built LAZILY per request so a missing Entra variable fails the
 * request with AuthConfigError (names only, never values) instead of breaking `next build`, and so
 * AUTH_MODE=demo deployments never need these variables.
 */
const adapter = withHashedSessionTokens(
  createHubAdapter({
    findUserById, findUserByEmail, findUserIdByAccount, createSessionRow,
    getSessionAndUserByTokenHash, updateSessionExpiry, deleteSessionByTokenHash,
  }),
);

const nextAuth = NextAuth(() => {
  const cfg = loadAuthConfig();
  return {
    secret: cfg.authSecret,
    adapter,
    // `database` sessions (ADR-006 §4): revocable, persisted in hub.session (token hashed).
    // Lifetime is an implementation default, not in the spec: 8 h, refreshed hourly.
    session: { strategy: 'database', maxAge: 8 * 60 * 60, updateAge: 60 * 60 },
    providers: [MicrosoftEntraID({ clientId: cfg.entraClientId, clientSecret: cfg.entraClientSecret })],
    pages: { signIn: LOGIN_PATH, error: LOGIN_PATH },
    callbacks: {
      // OQ-018 A: only pre-existing users, iss/tid re-checked (Auth.js already validates the issuer).
      async signIn({ account, profile }) {
        if (!account || !profile) return false;
        const decision = await decideSignIn({
          claims: profile as Record<string, unknown>,
          provider: account.provider,
          providerAccountId: account.providerAccountId,
          allowedTenantIds: cfg.allowedEntraTenants,
          store: {
            findUserIdByAccount, findUserByEmail, hasLinkedIdentity, hasActiveMembership: hasAnyActiveMembership, linkIdentity,
            findUserEmail: async (userId) => (await findUserById(userId))?.email ?? null,
            acceptInvitations: acceptInvitationsForSignIn,
          },
        });
        if (!decision.allow) logWarn('sign-in rejected', { reason: decision.reason });
        return signInCallbackResult(decision);
      },
    },
  };
});

// Explicit types: the inferred ones reference @auth/core internals (TS2742 with composite builds).
export const handlers: {
  GET: (req: NextRequest) => Promise<Response>;
  POST: (req: NextRequest) => Promise<Response>;
} = nextAuth.handlers;

/** Server action target for the login page: starts the Microsoft Entra ID flow. */
export async function signInWithEntra(redirectTo: string): Promise<void> {
  await nextAuth.signIn('microsoft-entra-id', { redirectTo });
}

/** Server action target for "Sign out": deletes the hub.session row (by token hash) and clears the cookie. */
export async function signOutOfEntra(redirectTo: string): Promise<void> {
  await nextAuth.signOut({ redirectTo });
}
