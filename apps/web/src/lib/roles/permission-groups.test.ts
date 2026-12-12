import { describe, expect, it } from 'vitest';
import { diffPermissions, groupCatalog, i18nId, isCovered, normalizeSelection, toggleDomain, toggleKey } from './permission-groups';

const CAT = ['platform.admin', 'platform.users.manage', 'crm.record.view', 'crm.record.manage', 'itsm.ticket.view'];

describe('groupCatalog', () => {
  it('groups by domain keeping catalog order', () => {
    expect(groupCatalog(CAT)).toEqual([
      { domain: 'platform', keys: ['platform.admin', 'platform.users.manage'] },
      { domain: 'crm', keys: ['crm.record.view', 'crm.record.manage'] },
      { domain: 'itsm', keys: ['itsm.ticket.view'] },
    ]);
  });
});

describe('selection helpers', () => {
  it('i18nId replaces dots so keys fit the flat message map', () => {
    expect(i18nId('platform.users.manage')).toBe('platform_users_manage');
    expect(i18nId('crm.*')).toBe('crm_all');
  });
  it('isCovered: exact key or the domain wildcard', () => {
    expect(isCovered(['crm.*'], 'crm.record.view')).toBe(true);
    expect(isCovered(['crm.record.view'], 'crm.record.view')).toBe(true);
    expect(isCovered(['crm.record.view'], 'crm.record.manage')).toBe(false);
    expect(isCovered(['crm.*'], 'itsm.ticket.view')).toBe(false);
  });
  it('toggleKey adds and removes a key', () => {
    expect(toggleKey([], 'crm.record.view')).toEqual(['crm.record.view']);
    expect(toggleKey(['crm.record.view', 'itsm.ticket.view'], 'crm.record.view')).toEqual(['itsm.ticket.view']);
  });
  it('toggleDomain: selecting the domain replaces its individual keys by the wildcard; toggling again clears the domain', () => {
    expect(toggleDomain(['crm.record.view', 'itsm.ticket.view'], 'crm')).toEqual(['itsm.ticket.view', 'crm.*']);
    expect(toggleDomain(['itsm.ticket.view', 'crm.*'], 'crm')).toEqual(['itsm.ticket.view']);
  });
  it('normalizeSelection drops keys already covered by a wildcard and duplicates', () => {
    expect(normalizeSelection(['crm.*', 'crm.record.view', 'itsm.ticket.view', 'itsm.ticket.view'])).toEqual(['crm.*', 'itsm.ticket.view']);
  });
  it('diffPermissions lists added and removed keys', () => {
    expect(diffPermissions(['a.b', 'c.d'], ['c.d', 'e.f'])).toEqual({ added: ['e.f'], removed: ['a.b'] });
    expect(diffPermissions(['a.b'], ['a.b'])).toEqual({ added: [], removed: [] });
  });
});
