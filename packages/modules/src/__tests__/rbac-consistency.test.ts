import { describe, it, expect } from 'vitest';
import { hubConfig } from '@hub/core';
import { getAllManifests } from '../registry.js';

/**
 * NFR-IMP-01 — no manifest may reference a permission the RBAC catalog does not
 * define. A menu entry gated on an undefined permission (or a module declaring
 * one) is a latent access-control bug: it is silently ungrantable by any role.
 * This is what masked the ITSM create/edit/comment gap until the 0006 wave.
 */
describe('manifest ↔ rbac catalog consistency', () => {
  const catalog = new Set(hubConfig.rbac.permissions.map((p) => p.key));
  const manifests = getAllManifests();

  it('every nav requiredPermission exists in config/rbac.json', () => {
    const missing: string[] = [];
    for (const m of manifests) {
      for (const entry of m.nav) {
        if (entry.requiredPermission !== null && !catalog.has(entry.requiredPermission)) {
          missing.push(`${m.id}: nav "${entry.label}" → ${entry.requiredPermission}`);
        }
      }
    }
    expect(missing, `nav permissions absent from rbac.json:\n${missing.join('\n')}`).toEqual([]);
  });

  it('every declared module permission exists in config/rbac.json', () => {
    const missing: string[] = [];
    for (const m of manifests) {
      for (const perm of m.permissions ?? []) {
        if (!catalog.has(perm)) missing.push(`${m.id}: declares ${perm}`);
      }
    }
    expect(missing, `declared permissions absent from rbac.json:\n${missing.join('\n')}`).toEqual([]);
  });

  it('every preset role references only catalog permissions or wildcards', () => {
    const invalid: string[] = [];
    for (const role of hubConfig.rbac.presetRoles) {
      for (const perm of role.permissions) {
        const ok = perm === '*' || perm.endsWith('.*') || catalog.has(perm);
        if (!ok) invalid.push(`${role.name}: ${perm}`);
      }
    }
    expect(invalid, `preset-role permissions absent from rbac.json:\n${invalid.join('\n')}`).toEqual([]);
  });
});
