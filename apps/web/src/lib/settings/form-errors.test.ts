import { describe, expect, it } from 'vitest';
import { SETTINGS_ERROR_KEYS, mapSettingsError } from './form-errors';

const trpc = (code: string, message: string): unknown => ({ message, data: { code } });
const zod = (path: (string | number)[]): unknown => trpc('BAD_REQUEST', JSON.stringify([{ code: 'too_small', path, message: 'x' }]));

describe('mapSettingsError', () => {
  it.each([
    ['CONFLICT', 'stale_settings', undefined], ['CONFLICT', 'unchanged', undefined], ['NOT_FOUND', 'org_not_found', undefined],
  ])('%s %s → key, no field', (code, reason, field) => {
    expect(mapSettingsError(trpc(code, reason))).toEqual({ key: reason, ...(field ? { field } : {}) });
  });
  it('maps the permission reason and UNAUTHORIZED to forbidden', () => {
    expect(mapSettingsError(trpc('FORBIDDEN', 'missing_permission'))).toEqual({ key: 'forbidden' });
    expect(mapSettingsError(trpc('UNAUTHORIZED', 'whatever'))).toEqual({ key: 'forbidden' });
  });
  it('maps Zod issues to the field that failed', () => {
    expect(mapSettingsError(zod(['name']))).toEqual({ key: 'invalid_name', field: 'name' });
    expect(mapSettingsError(zod(['ttlDays']))).toEqual({ key: 'invalid_ttl', field: 'ttlDays' });
    expect(mapSettingsError(zod(['maxPending']))).toEqual({ key: 'invalid_pending', field: 'maxPending' });
  });
  it('never shows raw server text: unknown reasons and non-errors are generic', () => {
    expect(mapSettingsError(trpc('INTERNAL_SERVER_ERROR', 'secret db detail'))).toEqual({ key: 'generic' });
    expect(mapSettingsError(trpc('CONFLICT', 'something else'))).toEqual({ key: 'generic' });
    expect(mapSettingsError(null)).toEqual({ key: 'generic' });
    expect(mapSettingsError('boom')).toEqual({ key: 'generic' });
    expect(mapSettingsError(zod(['unknown']))).toEqual({ key: 'generic' });
  });
  it('exposes every key it can return', () => {
    expect(SETTINGS_ERROR_KEYS).toContain('stale_settings');
    expect(SETTINGS_ERROR_KEYS).toContain('generic');
  });
});
