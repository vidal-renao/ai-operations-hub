import type { ModuleManifest } from '../types.js';

export const hotelManifest: ModuleManifest = {
  id: 'hotel',
  nav: [
    { label: 'Reservations', href: '/hotel/reservations', icon: 'bed',      bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Rooms',        href: '/hotel/rooms',        icon: 'key-round', bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Guests',      href: '/hotel/guests',       icon: 'user-circle', bucket: 'modules', requiredPermission: 'crm.record.view' },
    { label: 'Hotel Settings', href: '/hotel/settings', icon: 'settings', bucket: 'modules', requiredPermission: 'crm.record.manage' },
  ],
};
