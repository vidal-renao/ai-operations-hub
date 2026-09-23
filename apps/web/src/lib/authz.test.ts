import { describe, expect, it } from 'vitest';
import { isVerifiedAuthUser, selectAuthorizedTenant } from './authz';

const memberships = [
  {
    userId: 'u1', tenantId: 't1', tenantSlug: 'alpha', tenantName: 'Alpha',
    roleId: 'r1', roleName: 'Owner', permissions: ['*'],
  },
  {
    userId: 'u1', tenantId: 't2', tenantSlug: 'beta', tenantName: 'Beta',
    roleId: 'r2', roleName: 'Agent', permissions: ['itsm.ticket.view'],
  },
];

describe('authentication authorization boundary', () => {
  it('rejects identities whose email has not been confirmed', () => {
    expect(isVerifiedAuthUser({ id: 'auth-1', email: 'a@example.com', email_confirmed_at: null })).toBe(false);
    expect(isVerifiedAuthUser({ id: 'auth-1', email: 'a@example.com', email_confirmed_at: '2026-09-23T00:00:00Z' })).toBe(true);
  });

  it('authorizes only an exact membership slug and never falls back to another tenant', () => {
    expect(selectAuthorizedTenant(memberships, 'alpha')?.tenantId).toBe('t1');
    expect(selectAuthorizedTenant(memberships, 'beta')?.tenantId).toBe('t2');
    expect(selectAuthorizedTenant(memberships, 'gamma')).toBeUndefined();
  });
});
