import { describe, expect, it } from 'vitest';
import { ROLES_ERROR_KEYS, mapRolesError } from './form-errors';

const trpc = (code: string, message: string): unknown => ({ message, data: { code } });
const zod = (path: (string | number)[]): unknown => trpc('BAD_REQUEST', JSON.stringify([{ code: 'too_small', path, message: 'x' }]));

describe('mapRolesError', () => {
  it.each([
    ['CONFLICT', 'name_taken', 'name'], ['CONFLICT', 'stale_role', undefined], ['CONFLICT', 'role_in_use', undefined],
    ['CONFLICT', 'unchanged', undefined], ['FORBIDDEN', 'owner_role_protected', undefined],
    ['FORBIDDEN', 'permission_exceeds_actor', 'permissions'], ['FORBIDDEN', 'role_exceeds_actor', undefined],
    ['PRECONDITION_FAILED', 'self_lockout', 'permissions'], ['NOT_FOUND', 'role_not_found', undefined],
    ['BAD_REQUEST', 'unknown_permission', 'permissions'], ['BAD_REQUEST', 'wildcard_not_allowed', 'permissions'],
    ['BAD_REQUEST', 'duplicate_permission', 'permissions'],
  ])('%s/%s → stable key, field %s', (code, reason, field) => {
    const r = mapRolesError(trpc(code, reason));
    expect(r.key).toBe(reason);
    expect(r.field).toBe(field);
  });
  it('maps zod issues to the field', () => {
    expect(mapRolesError(zod(['name']))).toEqual({ key: 'invalid_name', field: 'name' });
    expect(mapRolesError(zod(['permissions', 3]))).toEqual({ key: 'invalid_permissions', field: 'permissions' });
  });
  it('never shows raw server text; unknown reasons and non-errors are generic', () => {
    expect(mapRolesError(trpc('CONFLICT', 'Helpdesk is weird')).key).toBe('generic');
    expect(mapRolesError(trpc('INTERNAL_SERVER_ERROR', 'boom')).key).toBe('generic');
    expect(mapRolesError(null).key).toBe('generic');
  });
  it('FORBIDDEN with an unknown message and UNAUTHORIZED are forbidden', () => {
    expect(mapRolesError(trpc('FORBIDDEN', 'Missing permission: platform.users.manage')).key).toBe('forbidden');
    expect(mapRolesError(trpc('UNAUTHORIZED', 'x')).key).toBe('forbidden');
  });
  it('exposes the keys for the i18n parity test', () => {
    for (const k of ['stale_role', 'role_in_use', 'self_lockout', 'owner_role_protected', 'generic']) expect(ROLES_ERROR_KEYS).toContain(k);
  });
});
