import { describe, expect, it } from 'vitest';
import { validateEntraIssuer } from './auth-entra.js';

const TID = '8f6a2c1e-3b4d-4e5f-9a7b-1c2d3e4f5a6b';
const OTHER = '11111111-2222-4333-8444-555555555555';
const iss = (tid: string): string => `https://login.microsoftonline.com/${tid}/v2.0`;

describe('validateEntraIssuer (T-1053 R2: multi-tenant `common` endpoint)', () => {
  it('accepts an issuer that matches the token tid', () => {
    expect(validateEntraIssuer({ iss: iss(TID), tid: TID })).toEqual({ ok: true, entraTenantId: TID });
  });

  it('rejects an issuer for a different tenant than tid', () => {
    expect(validateEntraIssuer({ iss: iss(OTHER), tid: TID })).toEqual({ ok: false, reason: 'issuer_tid_mismatch' });
  });

  it('rejects a missing or non-string tid or iss', () => {
    expect(validateEntraIssuer({ iss: iss(TID) })).toEqual({ ok: false, reason: 'missing_claims' });
    expect(validateEntraIssuer({ tid: TID })).toEqual({ ok: false, reason: 'missing_claims' });
    expect(validateEntraIssuer({ iss: 42, tid: TID })).toEqual({ ok: false, reason: 'missing_claims' });
  });

  it('rejects a tid that is not a UUID', () => {
    expect(validateEntraIssuer({ iss: iss('common'), tid: 'common' })).toEqual({ ok: false, reason: 'invalid_tid' });
  });

  it('rejects a foreign issuer host even when tid matches', () => {
    const evil = `https://evil.example.com/${TID}/v2.0`;
    expect(validateEntraIssuer({ iss: evil, tid: TID })).toEqual({ ok: false, reason: 'issuer_tid_mismatch' });
  });

  it('is case-insensitive on the tid only', () => {
    expect(validateEntraIssuer({ iss: iss(TID.toUpperCase()), tid: TID.toUpperCase() }).ok).toBe(true);
    expect(validateEntraIssuer({ iss: iss(TID.toUpperCase()), tid: TID }).ok).toBe(true);
  });
});
