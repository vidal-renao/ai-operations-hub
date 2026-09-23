import { getAllManifests } from '@hub/modules';

export interface ScaffoldTarget {
  moduleId: string;
  label: string;
  requiredPermission: string | null;
}

export function findScaffoldTarget(href: string): ScaffoldTarget | null {
  for (const manifest of getAllManifests()) {
    const entry = manifest.nav.find((item) => item.href === href);
    if (!entry) continue;
    return {
      moduleId: manifest.id,
      label: entry.label,
      requiredPermission: entry.requiredPermission,
    };
  }
  return null;
}

export function isScaffoldModuleActive(
  target: ScaffoldTarget,
  activeModules: readonly string[],
): boolean {
  return target.moduleId === 'platform' || activeModules.includes(target.moduleId);
}
