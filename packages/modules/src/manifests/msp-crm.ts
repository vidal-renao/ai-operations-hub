import type { ModuleManifest } from '../types.js';

export const mspCrmManifest: ModuleManifest = {
  id: 'msp_crm',
  nav: [
    { label: 'Service Contracts', href: '/crm/msp/contracts', icon: 'file-text', bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Service Quotes', href: '/crm/msp/quotes', icon: 'receipt', bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Customer Assets', href: '/crm/msp/assets', icon: 'server', bucket: 'modules', requiredPermission: 'crm.record.view', requiredPermissions: ['itsm.asset.manage'] },
    { label: 'Scheduled Maintenance', href: '/crm/msp/maintenance', icon: 'calendar-days', bucket: 'modules', requiredPermission: 'crm.record.view', requiredPermissions: ['itsm.asset.manage'] },
    { label: 'MSP Settings', href: '/crm/msp/settings', icon: 'settings', bucket: 'modules', requiredPermission: 'crm.record.manage' },
  ],
};
