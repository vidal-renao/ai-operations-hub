/**
 * Maps tRPC errors of the `roles` router to stable i18n keys (spec 0012, T-0701b task 6).
 * The raw server message is never displayed: only known reasons become text.
 */
export const ROLES_ERROR_KEYS = [
  'name_taken', 'stale_role', 'role_in_use', 'unchanged', 'owner_role_protected', 'permission_exceeds_actor',
  'role_exceeds_actor', 'self_lockout', 'role_not_found', 'unknown_permission', 'wildcard_not_allowed',
  'duplicate_permission', 'missing_permission', 'invalid_name', 'invalid_permissions', 'forbidden', 'generic',
] as const;
export type RolesErrorKey = (typeof ROLES_ERROR_KEYS)[number];
export type RoleField = 'name' | 'permissions';
export interface RolesError { key: RolesErrorKey; field?: RoleField }

const REASON_FIELD: Partial<Record<RolesErrorKey, RoleField>> = {
  name_taken: 'name', permission_exceeds_actor: 'permissions', self_lockout: 'permissions',
  unknown_permission: 'permissions', wildcard_not_allowed: 'permissions', duplicate_permission: 'permissions',
};
const REASONS = new Set<string>(ROLES_ERROR_KEYS);
const GENERIC: RolesError = { key: 'generic' };

interface ErrorShape { message?: unknown; data?: { code?: unknown } }

function zodField(message: string): RolesError | null {
  try {
    const issues: unknown = JSON.parse(message);
    if (!Array.isArray(issues)) return null;
    for (const i of issues) {
      const first = (i as { path?: unknown[] }).path?.[0];
      if (first === 'name') return { key: 'invalid_name', field: 'name' };
      if (first === 'permissions') return { key: 'invalid_permissions', field: 'permissions' };
    }
  } catch { /* not JSON */ }
  return null;
}

export function mapRolesError(err: unknown): RolesError {
  if (typeof err !== 'object' || err === null) return GENERIC;
  const e = err as ErrorShape;
  const code = typeof e.data?.code === 'string' ? e.data.code : undefined;
  const message = typeof e.message === 'string' ? e.message : '';
  if (code === 'UNAUTHORIZED') return { key: 'forbidden' };
  if (code === 'BAD_REQUEST' && !REASONS.has(message)) return zodField(message) ?? GENERIC;
  if (code === 'BAD_REQUEST' || code === 'FORBIDDEN' || code === 'CONFLICT' || code === 'NOT_FOUND' || code === 'PRECONDITION_FAILED') {
    if (REASONS.has(message) && message !== 'generic' && message !== 'forbidden') {
      const key = message as RolesErrorKey;
      const field = REASON_FIELD[key];
      return field ? { key, field } : { key };
    }
    return code === 'FORBIDDEN' ? { key: 'forbidden' } : GENERIC;
  }
  return GENERIC;
}
