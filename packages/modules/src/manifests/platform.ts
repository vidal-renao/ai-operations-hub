import type { ModuleManifest } from '../types.js';

export const platformManifest: ModuleManifest = {
  id: 'platform',
  nav: [
    { label: 'Dashboard',    href: '/dashboard',    icon: 'layout-dashboard', bucket: 'home',   requiredPermission: 'platform.dashboard.view' },
    { label: 'Marketplace',  href: '/marketplace',  icon: 'store',            bucket: 'admin',  requiredPermission: 'platform.marketplace.manage' },
    { label: 'Users & Roles',href: '/admin/users',  icon: 'users',            bucket: 'admin',  requiredPermission: 'platform.users.manage' },
    { label: 'Audit Log',    href: '/admin/audit',  icon: 'shield',           bucket: 'admin',  requiredPermission: 'platform.audit.view' },
    { label: 'Settings',     href: '/admin/settings',icon: 'settings',        bucket: 'admin',  requiredPermission: 'platform.admin' },
  ],
};
