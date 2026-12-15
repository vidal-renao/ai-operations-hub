import { describe, it, expect } from 'vitest';
import { planModuleToggle } from '../toggle.js';

const registry = [
  { id: 'crm', dependsOn: [] },
  { id: 'itsm', dependsOn: [] },
  { id: 'hotel', dependsOn: ['crm'] },
  { id: 'msp_crm', dependsOn: ['itsm', 'crm'] },
];

describe('planModuleToggle', () => {
  it('activates a module whose dependencies are active', () => {
    expect(planModuleToggle({ registry, current: ['crm'], moduleId: 'hotel', activate: true }))
      .toEqual({ ok: true, changed: true, next: ['crm', 'hotel'] });
  });
  it('rejects activation with missing dependencies', () => {
    expect(planModuleToggle({ registry, current: ['crm'], moduleId: 'msp_crm', activate: true }))
      .toEqual({ ok: false, reason: 'missing_dependencies', modules: ['itsm'] });
  });
  it('rejects deactivating a module another active module needs', () => {
    expect(planModuleToggle({ registry, current: ['crm', 'hotel'], moduleId: 'crm', activate: false }))
      .toEqual({ ok: false, reason: 'required_by_active_module', modules: ['hotel'] });
  });
  it('deactivates a free module', () => {
    expect(planModuleToggle({ registry, current: ['crm', 'hotel'], moduleId: 'hotel', activate: false }))
      .toEqual({ ok: true, changed: true, next: ['crm'] });
  });
  it('is idempotent', () => {
    expect(planModuleToggle({ registry, current: ['crm'], moduleId: 'crm', activate: true }))
      .toEqual({ ok: true, changed: false, next: ['crm'] });
    expect(planModuleToggle({ registry, current: [], moduleId: 'itsm', activate: false }))
      .toEqual({ ok: true, changed: false, next: [] });
  });
  it('rejects an unknown module id', () => {
    expect(planModuleToggle({ registry, current: [], moduleId: 'nope', activate: true }))
      .toEqual({ ok: false, reason: 'unknown_module', modules: ['nope'] });
  });
});
