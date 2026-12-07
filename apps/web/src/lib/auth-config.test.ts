import { describe, expect, it } from 'vitest';
import { AuthConfigError, loadAuthConfig } from './auth-config.js';

const SECRET = 'a'.repeat(40);
const VALID = {
  AUTH_SECRET: SECRET,
  AUTH_MICROSOFT_ENTRA_ID_ID: 'client-id-value',
  AUTH_MICROSOFT_ENTRA_ID_SECRET: 'client-secret-value',
};

describe('loadAuthConfig (T-1053 task 3)', () => {
  it('returns the typed config when every variable is valid', () => {
    expect(loadAuthConfig(VALID)).toEqual({
      authSecret: SECRET,
      entraClientId: 'client-id-value',
      entraClientSecret: 'client-secret-value',
    });
  });

  it('names a missing variable and fails', () => {
    const withoutSecret: Record<string, string | undefined> = { ...VALID, AUTH_SECRET: undefined };
    const err = catchError(() => loadAuthConfig(withoutSecret));
    expect(err).toBeInstanceOf(AuthConfigError);
    expect((err as AuthConfigError).invalidVariables).toEqual(['AUTH_SECRET']);
  });

  it('rejects a too-short AUTH_SECRET', () => {
    const err = catchError(() => loadAuthConfig({ ...VALID, AUTH_SECRET: 'short' }));
    expect((err as AuthConfigError).invalidVariables).toEqual(['AUTH_SECRET']);
  });

  it('rejects an empty Entra secret', () => {
    const err = catchError(() => loadAuthConfig({ ...VALID, AUTH_MICROSOFT_ENTRA_ID_SECRET: '' }));
    expect((err as AuthConfigError).invalidVariables).toEqual(['AUTH_MICROSOFT_ENTRA_ID_SECRET']);
  });

  it('never leaks a secret value into the error message, JSON or stack', () => {
    const err = catchError(() => loadAuthConfig({ ...VALID, AUTH_SECRET: 'short-but-secret' })) as Error;
    expect(err.message).toContain('AUTH_SECRET');
    expect(err.message).not.toContain('short-but-secret');
    expect(JSON.stringify(err)).not.toContain('short-but-secret');
    expect(String(err.stack)).not.toContain('short-but-secret');
  });

  it('reports every invalid variable once, without values', () => {
    const err = catchError(() => loadAuthConfig({
      ...VALID,
      AUTH_SECRET: 'short-but-secret',
      AUTH_MICROSOFT_ENTRA_ID_SECRET: '',
    })) as AuthConfigError;
    expect(err.invalidVariables).toEqual(['AUTH_SECRET', 'AUTH_MICROSOFT_ENTRA_ID_SECRET']);
    expect(err.message).not.toContain('short-but-secret');
  });

  it('rejects whitespace around a value instead of trimming it', () => {
    const err = catchError(() => loadAuthConfig({ ...VALID, AUTH_SECRET: ` ${SECRET}` }));
    expect((err as AuthConfigError).invalidVariables).toEqual(['AUTH_SECRET']);
  });
});

function catchError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e: unknown) {
    return e;
  }
  throw new Error('expected a throw');
}
