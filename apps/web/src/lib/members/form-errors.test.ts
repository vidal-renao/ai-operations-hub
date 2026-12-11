import { describe, it, expect } from 'vitest';
import { mapMembersError, MEMBERS_ERROR_KEYS } from './form-errors.js';

const trpc = (code: string, message: string): unknown => ({ message, data: { code } });
const zod = (path: string[]): unknown =>
  trpc('BAD_REQUEST', JSON.stringify([{ code: 'invalid_string', path, message: 'Invalid' }]));

describe('mapMembersError', () => {
  it.each([
    ['CONFLICT', 'already_invited'], ['CONFLICT', 'already_member'], ['CONFLICT', 'not_pending'],
    ['FORBIDDEN', 'role_exceeds_actor'], ['FORBIDDEN', 'missing_permission'],
    ['NOT_FOUND', 'role_not_found'], ['NOT_FOUND', 'invitation_not_found'],
    ['TOO_MANY_REQUESTS', 'pending_limit'], ['TOO_MANY_REQUESTS', 'rate_limit'],
  ])('maps %s/%s to its stable key and never shows the raw message', (code, reason) => {
    const r = mapMembersError(trpc(code, reason));
    expect(r.key).toBe(reason);
  });

  it('puts already_invited / already_member on the email field', () => {
    expect(mapMembersError(trpc('CONFLICT', 'already_invited')).field).toBe('email');
    expect(mapMembersError(trpc('CONFLICT', 'already_member')).field).toBe('email');
  });

  it('puts role errors on the role field', () => {
    expect(mapMembersError(trpc('FORBIDDEN', 'role_exceeds_actor')).field).toBe('roleId');
    expect(mapMembersError(trpc('NOT_FOUND', 'role_not_found')).field).toBe('roleId');
  });

  it('maps zod issues to the field', () => {
    expect(mapMembersError(zod(['email']))).toEqual({ key: 'invalid_email', field: 'email' });
    expect(mapMembersError(zod(['roleId']))).toEqual({ key: 'invalid_role', field: 'roleId' });
    expect(mapMembersError(zod(['expectedEntraTid']))).toEqual({ key: 'invalid_tid', field: 'expectedEntraTid' });
  });

  it('unknown reasons, bad json and non-errors fall back to generic without leaking text', () => {
    expect(mapMembersError(trpc('CONFLICT', 'a@b.ch is weird')).key).toBe('generic');
    expect(mapMembersError(trpc('BAD_REQUEST', 'not json')).key).toBe('generic');
    expect(mapMembersError(trpc('INTERNAL_SERVER_ERROR', 'boom')).key).toBe('generic');
    expect(mapMembersError(null).key).toBe('generic');
    expect(mapMembersError('x').key).toBe('generic');
  });

  it('unauthorised codes map to forbidden regardless of message', () => {
    expect(mapMembersError(trpc('FORBIDDEN', 'whatever')).key).toBe('forbidden');
    expect(mapMembersError(trpc('UNAUTHORIZED', 'x')).key).toBe('forbidden');
  });

  it('exposes the list of keys for the i18n parity test', () => {
    expect(MEMBERS_ERROR_KEYS).toContain('generic');
    expect(MEMBERS_ERROR_KEYS).toContain('last_owner');
  });
});
