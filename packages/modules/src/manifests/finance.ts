import type { ModuleManifest } from '../types.js';

export const financeManifest: ModuleManifest = {
  id: 'finance',
  nav: [
    { label: 'Invoices', href: '/finance/invoices', icon: 'wallet',  bucket: 'modules', requiredPermission: null },
    { label: 'Expenses', href: '/finance/expenses', icon: 'receipt', bucket: 'modules', requiredPermission: null },
  ],
};
