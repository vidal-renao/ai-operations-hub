import { describe, expect, it } from 'vitest';
import { resolveScaffoldTarget } from './scaffold-target';

describe('resolveScaffoldTarget', () => {
  it('rejects hrefs that are not declared in a manifest', () => {
    expect(resolveScaffoldTarget('/made-up', ['crm'])).toBeNull();
  });

  it('rejects an inactive module even when its href is declared', () => {
    expect(resolveScaffoldTarget('/crm/contacts', [])).toBeNull();
  });

  it('returns the declared permission for active module scaffolds', () => {
    const target = resolveScaffoldTarget('/crm/contacts', ['crm']);
    expect(target?.moduleId).toBe('crm');
    expect(target?.requiredPermission).toBeTruthy();
  });
});
