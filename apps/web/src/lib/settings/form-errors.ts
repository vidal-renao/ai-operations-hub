/**
 * Maps tRPC errors of the `settings` router to stable i18n keys (spec 0015, T-0702a task 6).
 * The raw server message is never displayed: only known reasons become text.
 */
export const SETTINGS_ERROR_KEYS = [
  'stale_settings', 'unchanged', 'org_not_found', 'invalid_name', 'invalid_ttl', 'invalid_pending', 'forbidden', 'generic',
] as const;
export type SettingsErrorKey = (typeof SETTINGS_ERROR_KEYS)[number];
export type SettingsField = 'name' | 'ttlDays' | 'maxPending';
export interface SettingsError { key: SettingsErrorKey; field?: SettingsField }

const GENERIC: SettingsError = { key: 'generic' };
const PLAIN_REASONS = new Set<string>(['stale_settings', 'unchanged', 'org_not_found']);
const ZOD_FIELDS: Record<string, SettingsError> = {
  name: { key: 'invalid_name', field: 'name' },
  ttlDays: { key: 'invalid_ttl', field: 'ttlDays' },
  maxPending: { key: 'invalid_pending', field: 'maxPending' },
};

interface ErrorShape { message?: unknown; data?: { code?: unknown } }

function zodField(message: string): SettingsError | null {
  try {
    const issues: unknown = JSON.parse(message);
    if (!Array.isArray(issues)) return null;
    for (const i of issues) {
      const first = (i as { path?: unknown[] }).path?.[0];
      if (typeof first === 'string' && ZOD_FIELDS[first]) return ZOD_FIELDS[first];
    }
  } catch { /* not JSON */ }
  return null;
}

export function mapSettingsError(err: unknown): SettingsError {
  if (typeof err !== 'object' || err === null) return GENERIC;
  const e = err as ErrorShape;
  const code = typeof e.data?.code === 'string' ? e.data.code : undefined;
  const message = typeof e.message === 'string' ? e.message : '';
  if (code === 'UNAUTHORIZED') return { key: 'forbidden' };
  if (code === 'FORBIDDEN') return { key: 'forbidden' };
  if (code === 'BAD_REQUEST') return zodField(message) ?? GENERIC;
  if ((code === 'CONFLICT' || code === 'NOT_FOUND') && PLAIN_REASONS.has(message)) return { key: message as SettingsErrorKey };
  return GENERIC;
}
