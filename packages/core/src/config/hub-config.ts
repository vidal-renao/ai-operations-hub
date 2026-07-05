import moduleRegistryJson from '../../../../config/module.registry.json';
import navOrderJson from '../../../../config/nav.order.json';
import rbacJson from '../../../../config/rbac.json';
import industryTemplatesJson from '../../../../config/industry.templates.json';
import { ModuleRegistrySchema, NavOrderSchema, RbacSchema, IndustryTemplatesSchema } from './schemas.js';
import type { HubConfig } from './loader.js';

export const hubConfig: HubConfig = {
  moduleRegistry: ModuleRegistrySchema.parse(moduleRegistryJson),
  navOrder: NavOrderSchema.parse(navOrderJson),
  rbac: RbacSchema.parse(rbacJson),
  industryTemplates: IndustryTemplatesSchema.parse(industryTemplatesJson),
};
