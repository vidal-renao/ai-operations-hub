import type { HubConfig } from '@hub/core';
import { hasPermission } from '@hub/core';
import type { NavItem, NavSection } from './types.js';
import { getManifest } from './registry.js';

export interface NavigationInput {
  activeModules: readonly string[];
  userPermissions: readonly string[];
  config: HubConfig;
}

/**
 * resolveNavigation — pure function, no I/O.
 *
 * 1. Always prepends 'platform' (Dashboard, Admin) to the module list.
 * 2. For each module, collects nav entries the user has permission for.
 * 3. Groups by bucket and orders per nav.order.json positions.
 * 4. Returns only non-empty sections.
 */
export function resolveNavigation({ activeModules, userPermissions, config }: NavigationInput): NavSection[] {
  const perms = userPermissions as string[];
  const moduleIds = ['platform', ...activeModules];

  const bucketItems = new Map<string, NavItem[]>();

  for (const moduleId of moduleIds) {
    const manifest = getManifest(moduleId);
    if (!manifest) continue;

    for (const entry of manifest.nav) {
      if (entry.requiredPermission !== null && !hasPermission(perms, entry.requiredPermission)) {
        continue;
      }
      if (entry.requiredPermissions?.some((permission) => !hasPermission(perms, permission))) {
        continue;
      }
      const item: NavItem = { label: entry.label, href: entry.href, icon: entry.icon };
      const existing = bucketItems.get(entry.bucket);
      if (existing) {
        existing.push(item);
      } else {
        bucketItems.set(entry.bucket, [item]);
      }
    }
  }

  const orderedBuckets = [...config.navOrder.order].sort((a, b) => a.position - b.position);
  const sections: NavSection[] = [];

  for (const bucket of orderedBuckets) {
    const items = bucketItems.get(bucket.bucket) ?? [];
    if (items.length > 0) {
      sections.push({ bucket: bucket.bucket, label: bucket.label, items });
    }
  }

  return sections;
}
