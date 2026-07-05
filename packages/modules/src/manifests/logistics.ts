import type { ModuleManifest } from '../types.js';

export const logisticsManifest: ModuleManifest = {
  id: 'logistics',
  nav: [
    { label: 'Shipments', href: '/logistics/shipments', icon: 'truck',   bucket: 'modules', requiredPermission: null },
    { label: 'Routes',    href: '/logistics/routes',    icon: 'map-pin', bucket: 'modules', requiredPermission: null },
  ],
};
