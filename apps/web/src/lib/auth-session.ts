/**
 * Pure session resolution (T-1053 task 5, spec 0009, OQ-019).
 *
 * `demo`  → today's behaviour: the demo owner with every permission (the access gate still
 *           protects the app). Nothing here touches the store.
 * `entra` → cookie → `hub.session` (by token HASH) → user → `hub.membership` of the tenant the
 *           request is FOR → role permissions. Deny-by-default: every failure yields `[]`,
 *           never `['*']`.
 *
 * I/O lives behind `SessionStore` so the security rules are unit-testable without a database.
 */
import { hashSessionToken } from './auth-session-token.js';

export type AuthMode = 'demo' | 'entra';

export interface Session {
  /** Stable id of the acting principal; written to the audit log (`hub.user.id` in entra mode). */
  actorId: string;
  /** Effective permission set (see `config/rbac.json`). Empty when anything is missing. */
  permissions: readonly string[];
  /** Tenant the session was resolved for, when the call site named one. */
  tenantSlug?: string | undefined;
  /** A valid, unexpired session exists. */
  authenticated: boolean;
  /** The user holds a membership in `tenantSlug`. False for unknown tenants (same as foreign ones). */
  member: boolean;
}

export interface SessionStore {
  /** Looks a session up by the SHA-256 of its token. */
  findSession(tokenHash: string): Promise<{ userId: string; expiresAt: Date } | null>;
  /** Resolves a tenant slug to its id, or null. */
  findTenantId(slug: string): Promise<string | null>;
  /** Permissions of the user's ACTIVE membership in the tenant (`[]` without a role), or null without membership. */
  findMemberPermissions(tenantId: string, userId: string): Promise<readonly string[] | null>;
}

export function parseAuthMode(value: string | undefined): AuthMode {
  if (value === undefined || value === '') return 'demo';
  if (value === 'demo' || value === 'entra') return value;
  throw new Error("Invalid AUTH_MODE: expected 'demo' or 'entra'");
}

const COOKIE_NAMES = ['__Secure-authjs.session-token', 'authjs.session-token'] as const;

/** Extracts the Auth.js session token from a `Cookie` header value. */
export function parseSessionCookie(cookieHeader: string | null | undefined): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    if ((COOKIE_NAMES as readonly string[]).includes(name)) {
      const value = part.slice(eq + 1).trim();
      if (value) return value;
    }
  }
  return undefined;
}

export interface ResolveSessionInput {
  mode: AuthMode;
  store: SessionStore;
  now: Date;
  sessionToken?: string | undefined;
  tenantSlug?: string | undefined;
}

const ANONYMOUS = 'anonymous';

/** The demo owner (AUTH_MODE=demo). The only place `['*']` is produced. */
export function demoSession(tenantSlug?: string | undefined): Session {
  return { actorId: 'demo-user', permissions: ['*'], tenantSlug, authenticated: true, member: true };
}

export async function resolveSession(input: ResolveSessionInput): Promise<Session> {
  const { mode, store, now, sessionToken, tenantSlug } = input;
  if (mode === 'demo') {
    return demoSession(tenantSlug);
  }

  const unauthenticated: Session = { actorId: ANONYMOUS, permissions: [], tenantSlug, authenticated: false, member: false };
  if (!sessionToken) return unauthenticated;

  const found = await store.findSession(hashSessionToken(sessionToken));
  if (!found || found.expiresAt.getTime() <= now.getTime()) return unauthenticated;

  const authenticated: Session = { actorId: found.userId, permissions: [], tenantSlug, authenticated: true, member: false };
  if (!tenantSlug) return authenticated;

  const tenantId = await store.findTenantId(tenantSlug);
  if (!tenantId) return authenticated;
  const permissions = await store.findMemberPermissions(tenantId, found.userId);
  if (!permissions) return authenticated;
  return { ...authenticated, permissions, member: true };
}
