import { describe, expect, it } from 'vitest';
import { runAuthPreflight } from './auth-preflight';

const TID = '8f6a2c1e-3b4d-4e5f-9a7b-1c2d3e4f5a6b';
const valid = {
  AUTH_MODE: 'entra',
  AUTH_SECRET: 'x'.repeat(40),
  AUTH_MICROSOFT_ENTRA_ID_ID: '11111111-2222-3333-4444-555555555555',
  AUTH_MICROSOFT_ENTRA_ID_SECRET: 'client-secret-value',
  AUTH_ALLOWED_ENTRA_TENANTS: TID,
  AUTH_URL: 'https://hub.example.ch',
  DATABASE_URL: 'postgresql://u:p@h:5432/db',
};

const errors = (env: Record<string, string | undefined>) =>
  runAuthPreflight(env).checks.filter((c) => c.level === 'error').map((c) => c.name);

describe('runAuthPreflight', () => {
  it('passes a complete configuration and derives the redirect URI to register in Entra', () => {
    const r = runAuthPreflight(valid);
    expect(r.ok).toBe(true);
    expect(r.redirectUri).toBe('https://hub.example.ch/api/auth/callback/microsoft-entra-id');
  });

  it('fails when AUTH_MODE is not entra (the real login would be unreachable)', () => {
    expect(errors({ ...valid, AUTH_MODE: 'demo' })).toContain('AUTH_MODE');
    expect(errors({ ...valid, AUTH_MODE: undefined })).toContain('AUTH_MODE');
  });

  it.each(['AUTH_SECRET', 'AUTH_MICROSOFT_ENTRA_ID_ID', 'AUTH_MICROSOFT_ENTRA_ID_SECRET', 'AUTH_ALLOWED_ENTRA_TENANTS', 'DATABASE_URL'])(
    'fails and names %s when it is missing',
    (name) => {
      expect(errors({ ...valid, [name]: undefined })).toContain(name);
    },
  );

  it('rejects an allowlist with non-UUID entries such as "common"', () => {
    expect(errors({ ...valid, AUTH_ALLOWED_ENTRA_TENANTS: 'common' })).toContain('AUTH_ALLOWED_ENTRA_TENANTS');
  });

  it('rejects a non-https AUTH_URL except localhost', () => {
    expect(errors({ ...valid, AUTH_URL: 'http://hub.example.ch' })).toContain('AUTH_URL');
    expect(errors({ ...valid, AUTH_URL: 'http://localhost:3000' })).not.toContain('AUTH_URL');
    expect(errors({ ...valid, AUTH_URL: 'not a url' })).toContain('AUTH_URL');
  });

  it('warns (not fails) when AUTH_URL is unset and gives no redirect URI', () => {
    const r = runAuthPreflight({ ...valid, AUTH_URL: undefined });
    expect(r.ok).toBe(true);
    expect(r.redirectUri).toBeNull();
    expect(r.checks.find((c) => c.name === 'AUTH_URL')?.level).toBe('warn');
  });

  it('warns when a tenant-specific issuer overrides the multi-tenant default', () => {
    const r = runAuthPreflight({ ...valid, AUTH_MICROSOFT_ENTRA_ID_ISSUER: `https://login.microsoftonline.com/${TID}/v2.0` });
    expect(r.checks.find((c) => c.name === 'AUTH_MICROSOFT_ENTRA_ID_ISSUER')?.level).toBe('warn');
  });

  it('never leaks secret values in any message', () => {
    const r = runAuthPreflight({ ...valid, AUTH_SECRET: 'short-secret-value', AUTH_MICROSOFT_ENTRA_ID_SECRET: ' padded ' });
    const text = JSON.stringify(r);
    expect(text).not.toContain('short-secret-value');
    expect(text).not.toContain('padded');
    expect(text).not.toContain('postgresql://u:p@h');
  });
});
