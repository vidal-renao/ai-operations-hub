import type { ModuleManifest } from '../types.js';

export const aiAgentsManifest: ModuleManifest = {
  id: 'ai_agents',
  nav: [
    { label: 'AI Agents', href: '/ai/agents',   icon: 'bot',      bucket: 'ai', requiredPermission: 'ai.agents.manage' },
    { label: 'Copilot',   href: '/ai/copilot',  icon: 'sparkles', bucket: 'ai', requiredPermission: 'ai.copilot.use' },
  ],
};
