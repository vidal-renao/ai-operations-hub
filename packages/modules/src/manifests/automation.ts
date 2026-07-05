import type { ModuleManifest } from '../types.js';

export const automationManifest: ModuleManifest = {
  id: 'automation',
  nav: [
    { label: 'Workflows', href: '/ai/workflows', icon: 'zap', bucket: 'ai', requiredPermission: 'ai.workflows.manage' },
  ],
};
