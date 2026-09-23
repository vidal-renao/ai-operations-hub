import { getAllManifests } from '@hub/modules';

export interface ScaffoldTarget {
  moduleId: string;
  label: string;
  requiredPermission: string;
}

export function resolveScaffoldTarget(
  href: string,
  activeModules: readonly string[],
): ScaffoldTarget | null {
  for (const manifest of getAllManifests()) {
    const entry = manifest.nav.find((item) => item.href === href);
    if (!entry) continue;
    if (manifest.id !== 'platform' && !activeModules.includes(manifest.id)) return null;
    return {
      moduleId: manifest.id,
      label: entry.label,
      requiredPermission: entry.requiredPermission,
    };
  }
  return null;
}
