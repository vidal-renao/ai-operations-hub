import { describe, expect, it } from 'vitest';
import { findScaffoldTarget, isScaffoldModuleActive } from './scaffold-target';

describe('scaffold target resolution', () => {
  it('rejects hrefs that are not declared in a manifest', () => {
    expect(findScaffoldTarget('/made-up')).toBeNull();
  });

  it('resolves declared permission before any tenant lookup is needed', () => {
    const target = findScaffoldTarget('/crm/contacts');
    expect(target?.moduleId).toBe('crm');
    expect(target?.requiredPermission).toBeTruthy();
  });

  it('rejects inactive feature modules after authorization', () => {
    const target = findScaffoldTarget('/crm/contacts');
    expect(target).not.toBeNull();
    expect(isScaffoldModuleActive(target!, [])).toBe(false);
    expect(isScaffoldModuleActive(target!, ['crm'])).toBe(true);
  });
});
