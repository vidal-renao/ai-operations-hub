import { describe, it, expect } from 'vitest';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { loadConfig } from '../loader.js';
import { ModuleRegistrySchema, RbacSchema } from '../schemas.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
// Navigate from packages/core/src/config/__tests__/ up to project root, then into config/
const CONFIG_DIR = join(__dirname, '..', '..', '..', '..', '..', 'config');

describe('loadConfig', () => {
  it('loads and validates all four config files successfully', () => {
    const cfg = loadConfig(CONFIG_DIR);

    expect(cfg.moduleRegistry.modules.length).toBeGreaterThan(0);
    expect(cfg.industryTemplates.templates.length).toBeGreaterThan(0);
    expect(cfg.navOrder.order.length).toBeGreaterThan(0);
    expect(cfg.rbac.permissions.length).toBeGreaterThan(0);
    expect(cfg.rbac.presetRoles.length).toBeGreaterThan(0);
    const general = cfg.industryTemplates.templates.find((template) => template.id === 'general');
    expect(general).toBeDefined();
    expect(general?.defaultModules.length).toBeGreaterThan(0);
  });

  it('exposes dependsOn on every module entry', () => {
    const { modules } = loadConfig(CONFIG_DIR).moduleRegistry;
    for (const mod of modules) {
      expect(Array.isArray(mod.dependsOn)).toBe(true);
    }
  });

  it('all industry-template modules exist in the module registry', () => {
    const cfg = loadConfig(CONFIG_DIR);
    const moduleIds = new Set(cfg.moduleRegistry.modules.map((mod) => mod.id));
    for (const template of cfg.industryTemplates.templates) {
      for (const moduleId of template.defaultModules) {
        expect(moduleIds.has(moduleId), `${template.id} references unknown module ${moduleId}`).toBe(true);
      }
    }
  });

  it('module dependencies reference real modules and never self-reference', () => {
    const cfg = loadConfig(CONFIG_DIR);
    const moduleIds = new Set(cfg.moduleRegistry.modules.map((mod) => mod.id));
    for (const mod of cfg.moduleRegistry.modules) {
      for (const dependency of mod.dependsOn) {
        expect(dependency).not.toBe(mod.id);
        expect(moduleIds.has(dependency), `${mod.id} depends on unknown module ${dependency}`).toBe(true);
      }
    }
  });

  it('exposes presetRoles from rbac config', () => {
    const { presetRoles } = loadConfig(CONFIG_DIR).rbac;
    const names = presetRoles.map((r) => r.name);
    expect(names).toContain('Owner');
  });
});

describe('ModuleRegistrySchema', () => {
  it('rejects a module with an invalid tier', () => {
    expect(() =>
      ModuleRegistrySchema.parse({
        version: 1,
        modules: [
          { id: 'test', name: 'Test', icon: 'icon', tier: 'invalid-tier', entities: [], dependsOn: [] },
        ],
      }),
    ).toThrow();
  });

  it('rejects a module missing the required dependsOn field', () => {
    expect(() =>
      ModuleRegistrySchema.parse({
        version: 1,
        modules: [{ id: 'test', name: 'Test', icon: 'icon', tier: 'starter', entities: [] }],
      }),
    ).toThrow();
  });
});

describe('RbacSchema', () => {
  it('parses presetRoles with wildcard permissions', () => {
    const result = RbacSchema.parse({
      version: 1,
      permissions: [{ key: 'test.perm', label: 'Test' }],
      presetRoles: [{ name: 'Owner', permissions: ['*'] }],
    });
    expect(result.presetRoles[0]?.name).toBe('Owner');
    expect(result.presetRoles[0]?.permissions).toContain('*');
  });

  it('rejects a presetRole missing the permissions array', () => {
    expect(() =>
      RbacSchema.parse({
        version: 1,
        permissions: [],
        presetRoles: [{ name: 'Broken' }],
      }),
    ).toThrow();
  });
});
