/**
 * Maps tRPC errors of the `members` router to stable i18n keys (spec 0011, T-0701 task 6).
 * The raw server message is never displayed: only known reasons become text, so an email
 * or any other server string can never leak into the UI.
 */
export const MEMBERS_ERROR_KEYS = [
  'already_invited', 'already_member', 'role_exceeds_actor', 'target_exceeds_actor', 'role_not_found',
  'pending_limit', 'rate_limit', 'last_owner', 'not_pending', 'not_active', 'not_suspended', 'unchanged',
  'invitation_not_found', 'member_not_found', 'missing_permission',
  'invalid_email', 'invalid_role', 'invalid_tid', 'forbidden', 'generic',
] as const;
export type MembersErrorKey = (typeof MEMBERS_ERROR_KEYS)[number];
export type InviteField = 'email' | 'roleId' | 'expectedEntraTid';

export interface MembersError { key: MembersErrorKey; field?: InviteField }

const REASON_FIELD: Partial<Record<MembersErrorKey, InviteField>> = {
  already_invited: 'email', already_member: 'email', role_exceeds_actor: 'roleId', role_not_found: 'roleId',
};
const ZOD_FIELD: Record<string, { key: MembersErrorKey; field: InviteField }> = {
  email: { key: 'invalid_email', field: 'email' },
  roleId: { key: 'invalid_role', field: 'roleId' },
  expectedEntraTid: { key: 'invalid_tid', field: 'expectedEntraTid' },
};
const GENERIC: MembersError = { key: 'generic' };
const REASONS = new Set<string>(MEMBERS_ERROR_KEYS);

interface ErrorShape { message?: unknown; data?: { code?: unknown } }

function zodField(message: string): MembersError | null {
  try {
    const issues: unknown = JSON.parse(message);
    if (!Array.isArray(issues)) return null;
    for (const i of issues) {
      const first = (i as { path?: unknown[] }).path?.[0];
      if (typeof first === 'string' && first in ZOD_FIELD) return ZOD_FIELD[first] ?? null;
    }
  } catch { /* not JSON */ }
  return null;
}

export function mapMembersError(err: unknown): MembersError {
  if (typeof err !== 'object' || err === null) return GENERIC;
  const e = err as ErrorShape;
  const code = typeof e.data?.code === 'string' ? e.data.code : undefined;
  const message = typeof e.message === 'string' ? e.message : '';
  if (code === 'UNAUTHORIZED') return { key: 'forbidden' };
  if (code === 'BAD_REQUEST') return zodField(message) ?? GENERIC;
  if (code === 'FORBIDDEN' || code === 'CONFLICT' || code === 'NOT_FOUND' || code === 'TOO_MANY_REQUESTS' || code === 'PRECONDITION_FAILED') {
    if (REASONS.has(message) && message !== 'generic' && message !== 'forbidden') {
      const key = message as MembersErrorKey;
      const field = REASON_FIELD[key];
      return field ? { key, field } : { key };
    }
    return code === 'FORBIDDEN' ? { key: 'forbidden' } : GENERIC;
  }
  return GENERIC;
}
