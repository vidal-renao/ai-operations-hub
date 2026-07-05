import type { ModuleManifest } from '../types.js';

export const hrManifest: ModuleManifest = {
  id: 'hr',
  nav: [
    { label: 'Employees', href: '/hr/employees', icon: 'users',         bucket: 'modules', requiredPermission: null },
    { label: 'Leave',     href: '/hr/leave',     icon: 'calendar-days', bucket: 'modules', requiredPermission: null },
  ],
};
