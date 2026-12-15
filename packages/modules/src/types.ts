export type NavBucket = 'home' | 'modules' | 'ai' | 'insights' | 'admin';

export interface NavEntry {
  label: string;
  href: string;
  icon: string;
  bucket: NavBucket;
  requiredPermission: string | null;
  /** All listed permissions are required in addition to requiredPermission. */
  requiredPermissions?: readonly string[];
}

export interface ModuleManifest {
  id: string;
  nav: NavEntry[];
  /** Permissions declared by this module (used for RBAC catalog). */
  permissions?: string[];
  /** DB entity types owned by this module (e.g. "itsm_ticket"). */
  entities?: string[];
}

export interface NavItem {
  label: string;
  href: string;
  icon: string;
}

export interface NavSection {
  bucket: string;
  label: string;
  items: NavItem[];
}
