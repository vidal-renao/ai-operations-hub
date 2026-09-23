import { readFileSync } from 'fs';
import { join } from 'path';
import {
  ModuleRegistrySchema,
  IndustryTemplatesSchema,
  NavOrderSchema,
  RbacSchema,
  type ModuleRegistry,
  type IndustryTemplates,
  type NavOrder,
  type Rbac,
} from './schemas.js';

export interface HubConfig {
  moduleRegistry: ModuleRegistry;
  industryTemplates: IndustryTemplates;
  navOrder: NavOrder;
  rbac: Rbac;
}

function readJson(filePath: string): unknown {
  try {
    return JSON.parse(readFileSync(filePath, 'utf-8')) as unknown;
  } catch (cause) {
    throw new Error(`[hub/core] Failed to read config file: ${filePath}`, { cause });
  }
}

function assertUnique(values: readonly string[], label: string): void {
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) throw new Error(`[hub/core] Duplicate ${label}: ${value}`);
    seen.add(value);
  }
}

function permissionExists(permission: string, catalog: ReadonlySet<string>): boolean {
  if (permission === '*') return true;
  if (permission.endsWith('.*')) {
    const prefix = permission.slice(0, -1);
    return [...catalog].some((key) => key.startsWith(prefix));
  }
  return catalog.has(permission);
}

function validateCrossConfig(config: HubConfig): void {
  const moduleIds = config.moduleRegistry.modules.map((mod) => mod.id);
  const moduleIdSet = new Set(moduleIds);
  assertUnique(moduleIds, 'module id');
  assertUnique(config.industryTemplates.templates.map((template) => template.id), 'industry template id');
  assertUnique(config.rbac.permissions.map((permission) => permission.key), 'permission key');
  assertUnique(config.navOrder.order.map((item) => item.bucket), 'navigation bucket');

  for (const mod of config.moduleRegistry.modules) {
    for (const dependency of mod.dependsOn) {
      if (dependency === mod.id || !moduleIdSet.has(dependency)) {
        throw new Error(`[hub/core] Invalid dependency ${mod.id} -> ${dependency}`);
      }
    }
  }

  for (const template of config.industryTemplates.templates) {
    assertUnique(template.defaultModules, `default module in template ${template.id}`);
    for (const moduleId of template.defaultModules) {
      if (!moduleIdSet.has(moduleId)) {
        throw new Error(`[hub/core] Unknown module ${moduleId} in industry template ${template.id}`);
      }
    }
  }

  const permissionCatalog = new Set(config.rbac.permissions.map((permission) => permission.key));
  for (const role of config.rbac.presetRoles) {
    assertUnique(role.permissions, `permission in role ${role.name}`);
    for (const permission of role.permissions) {
      if (!permissionExists(permission, permissionCatalog)) {
        throw new Error(`[hub/core] Unknown permission ${permission} in preset role ${role.name}`);
      }
    }
  }

  if (!config.industryTemplates.templates.some((template) => template.id === 'general')) {
    throw new Error('[hub/core] Missing mandatory general industry template');
  }
}

export function loadConfig(configDir: string): HubConfig {
  const moduleRegistry = ModuleRegistrySchema.parse(
    readJson(join(configDir, 'module.registry.json')),
  );
  const industryTemplates = IndustryTemplatesSchema.parse(
    readJson(join(configDir, 'industry.templates.json')),
  );
  const navOrder = NavOrderSchema.parse(readJson(join(configDir, 'nav.order.json')));
  const rbac = RbacSchema.parse(readJson(join(configDir, 'rbac.json')));

  validateCrossConfig({ moduleRegistry, industryTemplates, navOrder, rbac });
  return { moduleRegistry, industryTemplates, navOrder, rbac };
}
