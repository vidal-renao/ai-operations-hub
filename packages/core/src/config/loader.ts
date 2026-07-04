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

export function loadConfig(configDir: string): HubConfig {
  const moduleRegistry = ModuleRegistrySchema.parse(
    readJson(join(configDir, 'module.registry.json')),
  );
  const industryTemplates = IndustryTemplatesSchema.parse(
    readJson(join(configDir, 'industry.templates.json')),
  );
  const navOrder = NavOrderSchema.parse(readJson(join(configDir, 'nav.order.json')));
  const rbac = RbacSchema.parse(readJson(join(configDir, 'rbac.json')));

  return { moduleRegistry, industryTemplates, navOrder, rbac };
}
