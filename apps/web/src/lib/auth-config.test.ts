import { describe, expect, it } from 'vitest';
import { AuthConfigError, loadAuthConfig } from './auth-config.js';

const SECRET = 'a'.repeat(40);
const VALID = {
  AUTH_SECRET: SECRET,
  AUTH_MICROSOFT_ENTRA_ID_ID: 'client-id-value',
  AUTH_MICROSOFT_ENTRA_ID_SECRET: 'client-secret-value',
  AUTH_ALLOWED_ENTRA_TENANTS: '8f6a2c1e-3b4d-4e5f-9a7b-1c2d3e4f5a6b',
};

describe('loadAuthConfig (T-1053 task 3)', () => {
  it('returns the typed config when every variable is valid', () => {
    expect(loadAuthConfig(VALID)).toEqual({
      authSecret: SECRET,
      entraClientId: 'client-id-value',
      entraClientSecret: 'client-secret-value',
      allowedEntraTenants: ['8f6a2c1e-3b4d-4e5f-9a7b-1c2d3e4f5a6b'],
    });
  });

  describe('AUTH_ALLOWED_ENTRA_TENANTS (OQ-020 A, fail-closed)', () => {
    const T1 = '8f6a2c1e-3b4d-4e5f-9a7b-1c2d3e4f5a6b';
    const T2 = '11111111-2222-4333-8444-555555555555';
    const names = (v: string | undefined) =>
      (catchError(() => loadAuthConfig({ ...VALID, AUTH_ALLOWED_ENTRA_TENANTS: v })) as AuthConfigError).invalidVariables;

    it('parses a comma-separated list, trimming spaces and lowercasing', () => {
      const cfg = loadAuthConfig({ ...VALID, AUTH_ALLOWED_ENTRA_TENANTS: ` ${T1.toUpperCase()} , ${T2} ` });
      expect(cfg.allowedEntraTenants).toEqual([T1, T2]);
    });
    it('is required: unset or empty fails (no implicit "allow all")', () => {
      expect(names(undefined)).toEqual(['AUTH_ALLOWED_ENTRA_TENANTS']);
      expect(names('')).toEqual(['AUTH_ALLOWED_ENTRA_TENANTS']);
      expect(names(' , ')).toEqual(['AUTH_ALLOWED_ENTRA_TENANTS']);
    });
    it('rejects any entry that is not a tenant UUID (e.g. "common", wildcards)', () => {
      expect(names('common')).toEqual(['AUTH_ALLOWED_ENTRA_TENANTS']);
      expect(names(`${T1},*`)).toEqual(['AUTH_ALLOWED_ENTRA_TENANTS']);
      expect(names(`${T1},organizations`)).toEqual(['AUTH_ALLOWED_ENTRA_TENANTS']);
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
