import Link from 'next/link';
import type { NavSection } from '@hub/modules';
import { NavIcon } from './nav-icon';
import { LocaleSwitcher } from './locale-switcher';
import type { Locale } from '@/lib/locale';
import { navCopy, SHELL_COPY } from './nav-copy';
import { OrganizationSwitcher } from './organization-switcher';

interface SidebarProps {
  sections: NavSection[];
  tenantSlug: string;
  tenantName: string;
  locale: Locale;
  memberships: readonly { tenantSlug: string; tenantName: string }[];
}

export function Sidebar({ sections, tenantSlug, tenantName, locale, memberships }: SidebarProps) {
  return (
    <nav
      className="hidden md:flex w-60 min-h-screen bg-ink flex-col shrink-0"
      aria-label={SHELL_COPY[locale].mainNavigation}
    >
      {/* Tenant header */}
      <div className="px-4 py-5 border-b border-sidebar-active">
        <span className="text-white text-subhead font-semibold truncate block leading-tight">
          {tenantName}
        </span>
        <span className="text-hub-slate-400 text-small">AI Operations Hub</span>
        <OrganizationSwitcher current={tenantSlug} memberships={memberships} label={SHELL_COPY[locale].organization} />
      </div>

      {/* Sections */}
      <div className="flex-1 py-3 overflow-y-auto">
        {sections.map(section => (
          <div key={section.bucket} className="mb-2">
            {section.bucket !== 'home' && (
              <p className="px-4 pt-3 pb-1 text-small text-hub-slate-600 uppercase tracking-widest font-semibold">
                {navCopy(locale, section.label)}
              </p>
            )}
            {section.items.map(item => (
              <Link
                key={item.href}
                href={`/app/${tenantSlug}${item.href}`}
                className="flex items-center gap-3 mx-2 px-3 py-2 rounded-md text-hub-slate-400 hover:text-white hover:bg-sidebar-active transition-colors"
              >
                <NavIcon name={item.icon} className="w-4 h-4 shrink-0" />
                <span className="text-body">{navCopy(locale, item.label)}</span>
              </Link>
            ))}
          </div>
        ))}
      </div>

      <div className="border-t border-sidebar-active px-4 py-3">
        <LocaleSwitcher locale={locale} label={SHELL_COPY[locale].language} />
        <form method="post" action="/api/auth/logout" className="mt-2">
          <button type="submit" className="text-small text-hub-slate-400 hover:text-white">{SHELL_COPY[locale].signOut}</button>
        </form>
      </div>
    </nav>
  );
}
