import type { ModuleManifest } from '../types.js';

export const realEstateManifest: ModuleManifest = {
  id: 'real_estate',
  nav: [
    { label: 'Properties', href: '/real-estate/properties', icon: 'building-2', bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Prospects', href: '/real-estate/prospects', icon: 'users', bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Visits', href: '/real-estate/visits', icon: 'calendar-days', bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Offers', href: '/real-estate/offers', icon: 'tag', bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Operations', href: '/real-estate/operations', icon: 'file-text', bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Real Estate Settings', href: '/real-estate/settings', icon: 'settings', bucket: 'modules', requiredPermission: 'crm.record.manage' },
  ],
};
