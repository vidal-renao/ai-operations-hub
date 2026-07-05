import type { ModuleManifest } from '../types.js';

export const analyticsManifest: ModuleManifest = {
  id: 'analytics',
  nav: [
    { label: 'Analytics', href: '/analytics', icon: 'bar-chart-2', bucket: 'insights', requiredPermission: null },
  ],
};
