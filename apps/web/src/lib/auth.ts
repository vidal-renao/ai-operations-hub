/**
 * The single authorization seam (FR-HARD-03).
 *
 * AUTH_MODE (OQ-019, default `demo`):
 *   demo  — the app is protected at the edge by the access gate (`middleware.ts`); inside it every
 *           request is the demo owner (`['*']`). Unchanged behaviour; no DB access.
 *   entra — T-0105/T-1053: Auth.js session cookie → `hub.session` → `hub.membership` of the tenant
 *           the request is for → role permissions. Deny-by-default (`[]`), never `['*']`.
 * The rules live in `auth-session.ts` (pure, unit-tested); this file only supplies the I/O.
 * Do not reconstruct `['*']` anywhere else. Switching production to `entra` is Fase D (T-1054),
 * gated on explicit CTO confirmation.
 */
import { parseAuthMode, parseSessionCookie, resolveSession } from './auth-session';
import type { Session } from './auth-session';
import { dbSessionStore } from './auth-store';

export type { Session } from './auth-session';

const COOKIE_NAMES = ['__Secure-authjs.session-token', 'authjs.session-token'] as const;



export interface GetSessionOptions {
  tenantSlug?: string | undefined;
  /** Route handlers pass their Request; Server Components omit it and cookies() is read instead. */
  request?: Request | undefined;
}

/** Resolves the current session (see AUTH_MODE above). */
export async function getSession(opts: GetSessionOptions = {}): Promise<Session> {
  const mode = parseAuthMode(process.env['AUTH_MODE']);
  if (mode === 'demo') return resolveSession({ mode, store: dbSessionStore, now: new Date(), tenantSlug: opts.tenantSlug });

  let sessionToken: string | undefined;
  if (opts.request) {
    sessionToken = parseSessionCookie(opts.request.headers.get('cookie'));
  } else {
    const { cookies } = await import('next/headers');
    const jar = await cookies();
    for (const name of COOKIE_NAMES) {
      const value = jar.get(name)?.value;
      if (value) { sessionToken = value; break; }
    }
  }
  return resolveSession({ mode, store: dbSessionStore, now: new Date(), sessionToken, tenantSlug: opts.tenantSlug });
}
