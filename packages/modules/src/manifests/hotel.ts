import type { ModuleManifest } from '../types.js';

export const hotelManifest: ModuleManifest = {
  id: 'hotel',
  nav: [
    { label: 'Reservations', href: '/hotel/reservations', icon: 'bed',      bucket: 'modules', requiredPermission: null },
    { label: 'Rooms',        href: '/hotel/rooms',        icon: 'key-round', bucket: 'modules', requiredPermission: null },
    { label: 'Housekeeping', href: '/hotel/housekeeping', icon: 'wand-2',    bucket: 'modules', requiredPermission: null },
  ],
};
