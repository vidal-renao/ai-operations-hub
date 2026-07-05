export type NavBucket = 'home' | 'modules' | 'ai' | 'insights' | 'admin';

export interface NavEntry {
  label: string;
  href: string;
  icon: string;
  bucket: NavBucket;
  requiredPermission: string | null;
}

export interface ModuleManifest {
  id: string;
  nav: NavEntry[];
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
