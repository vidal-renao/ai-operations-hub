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

const AuthEnvSchema = z.object({
  AUTH_SECRET: z.string().min(32, 'must be at least 32 characters').refine(noEdgeWhitespace, NO_EDGE_WHITESPACE),
  AUTH_MICROSOFT_ENTRA_ID_ID: z.string().min(1).refine(noEdgeWhitespace, NO_EDGE_WHITESPACE),
  AUTH_MICROSOFT_ENTRA_ID_SECRET: z.string().min(1).refine(noEdgeWhitespace, NO_EDGE_WHITESPACE),
});

export interface AuthConfig {
  readonly authSecret: string;
  readonly entraClientId: string;
  readonly entraClientSecret: string;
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
  };
}
