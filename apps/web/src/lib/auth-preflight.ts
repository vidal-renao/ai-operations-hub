import { AuthConfigError, loadAuthConfig } from './auth-config';

/**
 * Offline pre-flight for the real Entra login (T-1053). Checks the environment BEFORE the first
 * OIDC attempt and derives the redirect URI to register in the Entra app. It makes no network
 * calls and never echoes a value: messages name variables only.
 */
export type PreflightLevel = 'ok' | 'warn' | 'error';

export interface PreflightCheck {
  readonly name: string;
  readonly level: PreflightLevel;
  readonly message: string;
}

export interface PreflightResult {
  readonly ok: boolean;
  readonly checks: readonly PreflightCheck[];
  /** Redirect URI to register in the Entra app, or null when AUTH_URL is not set/valid. */
  readonly redirectUri: string | null;
}

/** Auth.js callback path for the `microsoft-entra-id` provider id. */
const CALLBACK_PATH = '/api/auth/callback/microsoft-entra-id';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

type Env = Readonly<Record<string, string | undefined>>;

export function runAuthPreflight(env: Env): PreflightResult {
  const checks: PreflightCheck[] = [];
  const add = (name: string, level: PreflightLevel, message: string): void => {
    checks.push({ name, level, message });
  };

  if (env['AUTH_MODE'] === 'entra') add('AUTH_MODE', 'ok', 'entra');
  else add('AUTH_MODE', 'error', 'must be "entra" for the real login (otherwise /login and /api/auth/* return 404)');

  const invalid = new Set<string>();
  try {
    loadAuthConfig(env);
  } catch (error) {
    if (error instanceof AuthConfigError) error.invalidVariables.forEach((v) => invalid.add(v));
    else throw error;
  }
  for (const name of ['AUTH_SECRET', 'AUTH_MICROSOFT_ENTRA_ID_ID', 'AUTH_MICROSOFT_ENTRA_ID_SECRET', 'AUTH_ALLOWED_ENTRA_TENANTS']) {
    if (invalid.has(name)) add(name, 'error', 'missing or invalid (see .env.example for the expected format)');
    else add(name, 'ok', 'set and well-formed');
  }

  if (env['DATABASE_URL']) add('DATABASE_URL', 'ok', 'set');
  else add('DATABASE_URL', 'error', 'missing: sessions are stored in hub.session');

  let redirectUri: string | null = null;
  const rawUrl = env['AUTH_URL'];
  if (!rawUrl) {
    add('AUTH_URL', 'warn', 'not set: Auth.js derives the host from the request (Vercel/AUTH_TRUST_HOST); the redirect URI below cannot be computed');
  } else {
    try {
      const url = new URL(rawUrl);
      if (url.protocol !== 'https:' && !LOCAL_HOSTS.has(url.hostname)) {
        add('AUTH_URL', 'error', 'must use https (http is only accepted for localhost)');
      } else {
        redirectUri = `${url.origin}${CALLBACK_PATH}`;
        add('AUTH_URL', 'ok', 'valid');
      }
    } catch {
      add('AUTH_URL', 'error', 'is not a valid URL');
    }
  }

  if (env['AUTH_MICROSOFT_ENTRA_ID_ISSUER']) {
    add('AUTH_MICROSOFT_ENTRA_ID_ISSUER', 'warn', 'overrides the multi-tenant `common` issuer: only that Entra tenant could sign in (ADR-006 expects `common`)');
  }

  return { ok: checks.every((c) => c.level !== 'error'), checks, redirectUri };
}
