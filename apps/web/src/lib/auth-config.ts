import { z } from 'zod';

/**
 * Auth.js configuration (T-1053 task 3). Validated at startup so a missing or malformed
 * secret fails loudly instead of running with an empty value.
 *
 * Error messages name the variables that are wrong, never their values.
 */
// Whitespace is rejected, not trimmed: a silently altered secret would be a different secret.
const noEdgeWhitespace = (value: string): boolean => value === value.trim();
const NO_EDGE_WHITESPACE = 'must not start or end with whitespace';

const TENANT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Comma-separated Entra tenant ids allowed to sign in (OQ-020 A). Required and fail-closed: an
 * empty list is a configuration error, never "allow all". Only real tenant UUIDs are accepted
 * (no `common`/`organizations`/wildcards). Whitespace around entries is ignored; the list is not a secret.
 */
const AllowedTenantsSchema = z
  .string()
  .transform((raw) => raw.split(',').map((t) => t.trim()).filter((t) => t.length > 0))
  .pipe(
    z.array(z.string().regex(TENANT_UUID, 'must be tenant UUIDs')).min(1, 'at least one tenant id is required'),
  )
  .transform((ids) => [...new Set(ids.map((t) => t.toLowerCase()))]);

const AuthEnvSchema = z.object({
  AUTH_SECRET: z.string().min(32, 'must be at least 32 characters').refine(noEdgeWhitespace, NO_EDGE_WHITESPACE),
  AUTH_MICROSOFT_ENTRA_ID_ID: z.string().min(1).refine(noEdgeWhitespace, NO_EDGE_WHITESPACE),
  AUTH_MICROSOFT_ENTRA_ID_SECRET: z.string().min(1).refine(noEdgeWhitespace, NO_EDGE_WHITESPACE),
  AUTH_ALLOWED_ENTRA_TENANTS: AllowedTenantsSchema,
});

export interface AuthConfig {
  readonly authSecret: string;
  readonly entraClientId: string;
  readonly entraClientSecret: string;
  /** Entra tenant ids (lowercase UUIDs) allowed to sign in. */
  readonly allowedEntraTenants: readonly string[];
}

export class AuthConfigError extends Error {
  constructor(readonly invalidVariables: readonly string[]) {
    super(`Invalid authentication configuration: ${invalidVariables.join(', ')}`);
    this.name = 'AuthConfigError';
  }
}

/** Parses the auth environment. Throws AuthConfigError naming the invalid variables. */
export function loadAuthConfig(env: Readonly<Record<string, string | undefined>> = process.env): AuthConfig {
  const parsed = AuthEnvSchema.safeParse(env);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
    throw new AuthConfigError(names);
  }
  return {
    authSecret: parsed.data.AUTH_SECRET,
    entraClientId: parsed.data.AUTH_MICROSOFT_ENTRA_ID_ID,
    entraClientSecret: parsed.data.AUTH_MICROSOFT_ENTRA_ID_SECRET,
    allowedEntraTenants: parsed.data.AUTH_ALLOWED_ENTRA_TENANTS,
  };
}
