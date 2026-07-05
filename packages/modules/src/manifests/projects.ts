import type { ModuleManifest } from '../types.js';

export const projectsManifest: ModuleManifest = {
  id: 'projects',
  nav: [
    { label: 'Projects', href: '/projects',       icon: 'kanban',       bucket: 'modules', requiredPermission: null },
    { label: 'Tasks',    href: '/projects/tasks', icon: 'check-square', bucket: 'modules', requiredPermission: null },
  ],
};
