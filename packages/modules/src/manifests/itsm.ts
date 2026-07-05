import type { ModuleManifest } from '../types.js';

export const itsmManifest: ModuleManifest = {
  id: 'itsm',
  nav: [
    { label: 'Tickets', href: '/itsm/tickets', icon: 'ticket',  bucket: 'modules', requiredPermission: 'itsm.ticket.view' },
    { label: 'Assets',  href: '/itsm/assets',  icon: 'server',  bucket: 'modules', requiredPermission: 'itsm.asset.manage' },
  ],
};
