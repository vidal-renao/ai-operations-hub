import type { ModuleManifest } from '../types.js';

export const procurementManifest: ModuleManifest = {
  id: 'procurement',
  nav: [
    { label: 'Purchase Orders', href: '/procurement/orders',   icon: 'receipt',   bucket: 'modules', requiredPermission: null },
    { label: 'Vendors',         href: '/procurement/vendors',  icon: 'building-2',bucket: 'modules', requiredPermission: null },
  ],
};
