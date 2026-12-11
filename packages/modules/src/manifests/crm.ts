import type { ModuleManifest } from '../types.js';

export const crmManifest: ModuleManifest = {
  id: 'crm',
  nav: [
    { label: 'Contacts', href: '/crm/contacts', icon: 'user-circle',  bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Accounts', href: '/crm/accounts', icon: 'building-2',   bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Deals',    href: '/crm/deals',    icon: 'tag',           bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Tasks',    href: '/crm/tasks',    icon: 'check-square',  bucket: 'modules', requiredPermission: 'crm.record.view' },
  ],
};
