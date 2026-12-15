/**
 * planModuleToggle — pure rule check for activating/deactivating a module (Marketplace).
 * No I/O: the caller supplies the registry's `{ id, dependsOn }` list and the tenant's current modules.
 */
export interface ModuleDef {
  id: string;
  dependsOn: readonly string[];
}

export type ToggleDenial = 'unknown_module' | 'missing_dependencies' | 'required_by_active_module';

export type TogglePlan =
  | { ok: true; changed: boolean; next: string[] }
  | { ok: false; reason: ToggleDenial; modules: string[] };

export function planModuleToggle(input: {
  registry: readonly ModuleDef[];
  current: readonly string[];
  moduleId: string;
  activate: boolean;
}): TogglePlan {
  const { registry, current, moduleId, activate } = input;
  const target = registry.find((m) => m.id === moduleId);
  if (!target) return { ok: false, reason: 'unknown_module', modules: [moduleId] };

  const active = new Set(current);
  if (activate) {
    const missing = target.dependsOn.filter((dep) => !active.has(dep));
    if (missing.length > 0) return { ok: false, reason: 'missing_dependencies', modules: missing };
    if (active.has(moduleId)) return { ok: true, changed: false, next: [...current] };
    return { ok: true, changed: true, next: [...current, moduleId] };
  }

  const dependents = registry.filter((m) => active.has(m.id) && m.dependsOn.includes(moduleId)).map((m) => m.id);
  if (dependents.length > 0) return { ok: false, reason: 'required_by_active_module', modules: dependents };
  if (!active.has(moduleId)) return { ok: true, changed: false, next: [...current] };
  return { ok: true, changed: true, next: current.filter((m) => m !== moduleId) };
}
