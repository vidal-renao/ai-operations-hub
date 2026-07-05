import type { ModuleManifest } from '../types.js';

export const documentsManifest: ModuleManifest = {
  id: 'documents',
  nav: [
    { label: 'Documents', href: '/documents', icon: 'folder-open', bucket: 'modules', requiredPermission: 'docs.view' },
  ],
};
