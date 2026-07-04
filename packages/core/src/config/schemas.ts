import { z } from 'zod';

// ── module.registry.json ─────────────────────────────────────────────────────

export const ModuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  icon: z.string(),
  tier: z.enum(['starter', 'growth', 'industry', 'ai']),
  entities: z.array(z.string()),
  dependsOn: z.array(z.string()),
});

export const ModuleRegistrySchema = z.object({
  version: z.number(),
  modules: z.array(ModuleSchema),
});

// ── industry.templates.json ──────────────────────────────────────────────────

export const IndustryTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  defaultModules: z.array(z.string()),
});

export const IndustryTemplatesSchema = z.object({
  version: z.number(),
  templates: z.array(IndustryTemplateSchema),
});

// ── nav.order.json ───────────────────────────────────────────────────────────

export const NavBucketSchema = z.object({
  bucket: z.string(),
  label: z.string(),
  position: z.number(),
});

export const NavOrderSchema = z.object({
  version: z.number(),
  order: z.array(NavBucketSchema),
});

// ── rbac.json ────────────────────────────────────────────────────────────────

export const PermissionSchema = z.object({
  key: z.string(),
  label: z.string(),
});

export const PresetRoleSchema = z.object({
  name: z.string(),
  permissions: z.array(z.string()),
});

export const RbacSchema = z.object({
  version: z.number(),
  permissions: z.array(PermissionSchema),
  presetRoles: z.array(PresetRoleSchema),
});

// ── Inferred types ───────────────────────────────────────────────────────────

export type Module = z.infer<typeof ModuleSchema>;
export type ModuleRegistry = z.infer<typeof ModuleRegistrySchema>;
export type IndustryTemplate = z.infer<typeof IndustryTemplateSchema>;
export type IndustryTemplates = z.infer<typeof IndustryTemplatesSchema>;
export type NavBucket = z.infer<typeof NavBucketSchema>;
export type NavOrder = z.infer<typeof NavOrderSchema>;
export type Permission = z.infer<typeof PermissionSchema>;
export type PresetRole = z.infer<typeof PresetRoleSchema>;
export type Rbac = z.infer<typeof RbacSchema>;
