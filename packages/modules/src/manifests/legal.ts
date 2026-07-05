import type { ModuleManifest } from '../types.js';

export const legalManifest: ModuleManifest = {
  id: 'legal',
  nav: [
    { label: 'Cases',     href: '/legal/cases',     icon: 'scale',     bucket: 'modules', requiredPermission: null },
    { label: 'Contracts', href: '/legal/contracts', icon: 'file-text', bucket: 'modules', requiredPermission: null },
  ],
};
