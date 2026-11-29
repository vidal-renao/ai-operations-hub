import { describe, expect, it } from 'vitest';
import { hasPermission } from './permissions';

describe('CRM permission implication', () => {
  it('allows a CRM manager to read records used by the management workflow', () => {
    expect(hasPermission(['crm.record.manage'], 'crm.record.view')).toBe(true);
  });
  it('keeps a CRM reader unable to modify records', () => {
    expect(hasPermission(['crm.record.view'], 'crm.record.manage')).toBe(false);
  });
  it('does not extend CRM management to another domain or permission', () => {
    expect(hasPermission(['crm.record.manage'], 'docs.view')).toBe(false);
    expect(hasPermission(['crm.record.manage'], 'platform.users.manage')).toBe(false);
    expect(hasPermission([], 'crm.record.view')).toBe(false);
  });
  it('preserves exact, domain wildcard and owner permissions', () => {
    expect(hasPermission(['crm.*'], 'crm.record.view')).toBe(true);
    expect(hasPermission(['*'], 'crm.record.manage')).toBe(true);
    expect(hasPermission(['docs.view'], 'docs.view')).toBe(true);
  });
});
