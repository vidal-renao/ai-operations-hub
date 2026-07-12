/**
 * The single authorization seam (FR-HARD-03).
 *
 * ┌─────────────────────────────────────────────────────────────────────────────┐
 * │  DEMO MODE — this is the ONLY place demo owner permissions are produced.      │
 * │  Every caller (tRPC context, tenant layout) goes through getSession().        │
 * │  Landing real SSO / per-user RBAC (T-0105) is a change to THIS function only. │
 * └─────────────────────────────────────────────────────────────────────────────┘
 *
 * Until SSO lands, the app is protected at the edge by the access gate
 * (`apps/web/src/middleware.ts`); inside the gate every request is treated as the tenant
 * owner (`['*']`). Do not reconstruct `['*']` anywhere else — grep for it and you should find
 * only this file. When T-0105 arrives, resolve the real user from the session cookie / IdP here
 * and return their actual permission set; no call site changes.
 */

export interface Session {
  /** Stable id of the acting principal; written to the audit log. */
  actorId: string;
  /** The caller's effective permission set (see `config/rbac.json`). */
  permissions: readonly string[];
  /** Tenant the session is scoped to, when known at the call site. */
  tenantSlug?: string | undefined;
}

export interface GetSessionOptions {
  tenantSlug?: string | undefined;
}

/** Resolves the current session. DEMO: always the tenant owner until T-0105 (SSO). */
export function getSession(opts: GetSessionOptions = {}): Session {
  return {
    actorId: 'demo-user',
    permissions: ['*'],
    tenantSlug: opts.tenantSlug,
  };
}
