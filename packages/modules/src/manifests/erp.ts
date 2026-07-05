import type { ModuleManifest } from '../types.js';

export const erpManifest: ModuleManifest = {
  id: 'erp',
  nav: [
    { label: 'Products', href: '/erp/products', icon: 'package',       bucket: 'modules', requiredPermission: null },
    { label: 'Orders',   href: '/erp/orders',   icon: 'shopping-cart', bucket: 'modules', requiredPermission: null },
  ],
};
