import type { ModuleManifest } from './types.js';
import { platformManifest }   from './manifests/platform.js';
import { itsmManifest }       from './manifests/itsm.js';
import { crmManifest }        from './manifests/crm.js';
import { realEstateManifest } from './manifests/real-estate.js';
import { mspCrmManifest } from './manifests/msp-crm.js';
import { hotelManifest }      from './manifests/hotel.js';
import { legalManifest }      from './manifests/legal.js';
import { documentsManifest }  from './manifests/documents.js';
import { financeManifest }    from './manifests/finance.js';
import { knowledgeManifest }  from './manifests/knowledge.js';
import { aiAgentsManifest }   from './manifests/ai-agents.js';
import { automationManifest } from './manifests/automation.js';
import { analyticsManifest }  from './manifests/analytics.js';
import { projectsManifest }   from './manifests/projects.js';
import { erpManifest }        from './manifests/erp.js';
import { hrManifest }         from './manifests/hr.js';
import { logisticsManifest }  from './manifests/logistics.js';
import { procurementManifest }from './manifests/procurement.js';

const MANIFESTS: ReadonlyMap<string, ModuleManifest> = new Map([
  ['platform',    platformManifest],
  ['itsm',        itsmManifest],
  ['crm',         crmManifest],
  ['real_estate', realEstateManifest],
  ['msp_crm',     mspCrmManifest],
  ['hotel',       hotelManifest],
  ['legal',       legalManifest],
  ['documents',   documentsManifest],
  ['finance',     financeManifest],
  ['knowledge',   knowledgeManifest],
  ['ai_agents',   aiAgentsManifest],
  ['automation',  automationManifest],
  ['analytics',   analyticsManifest],
  ['projects',    projectsManifest],
  ['erp',         erpManifest],
  ['hr',          hrManifest],
  ['logistics',   logisticsManifest],
  ['procurement', procurementManifest],
]);

export function getManifest(moduleId: string): ModuleManifest | undefined {
  return MANIFESTS.get(moduleId);
}

export function getAllManifests(): ModuleManifest[] {
  return [...MANIFESTS.values()];
}
