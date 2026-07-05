import type { ModuleManifest } from '../types.js';

export const knowledgeManifest: ModuleManifest = {
  id: 'knowledge',
  nav: [
    { label: 'Knowledge Base', href: '/knowledge', icon: 'book-open', bucket: 'modules', requiredPermission: null },
  ],
};
