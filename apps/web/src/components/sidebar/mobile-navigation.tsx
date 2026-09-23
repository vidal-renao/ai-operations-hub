import Link from 'next/link';
import type { NavSection } from '@hub/modules';
import type { Locale } from '@/lib/locale';
import { NavIcon } from './nav-icon';
import { OrganizationSwitcher } from './organization-switcher';
import { LocaleSwitcher } from './locale-switcher';
import { navCopy, SHELL_COPY } from './nav-copy';

interface Props {
  sections: NavSection[];
  tenantSlug: string;
  tenantName: string;
  locale: Locale;
  memberships: readonly { tenantSlug: string; tenantName: string }[];
}

export function MobileNavigation({ sections, tenantSlug, tenantName, locale, memberships }: Props) {
  const allItems = sections.flatMap((section) => section.items);
  const preferred = ['/dashboard', '/search', '/ai/copilot'];
  const shortcuts = preferred
    .map((href) => allItems.find((item) => item.href === href))
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .slice(0, 3);

  return (
    <div className="md:hidden">
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-hub-slate-200 bg-white px-4">
        <div className="min-w-0">
          <strong className="block truncate text-body text-ink">{tenantName}</strong>
          <span className="text-small text-hub-slate-500">AI Operations Hub</span>
        </div>
        <details className="relative">
          <summary className="cursor-pointer list-none rounded-md border border-hub-slate-300 px-3 py-2 text-small font-semibold text-ink">
            {SHELL_COPY[locale].menu}
          </summary>
          <div className="absolute right-0 mt-2 max-h-[72vh] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-hub-slate-200 bg-ink p-3 shadow-card">
            <OrganizationSwitcher current={tenantSlug} memberships={memberships} label={SHELL_COPY[locale].organization} />
            <div className="mt-2">
              {sections.map((section) => (
                <section key={section.bucket} className="mb-3">
                  {section.bucket !== 'home' ? (
                    <p className="px-2 pb-1 pt-2 text-small font-semibold uppercase tracking-widest text-hub-slate-500">{navCopy(locale, section.label)}</p>
                  ) : null}
                  {section.items.map((item) => (
                    <Link
                      key={item.href}
                      href={`/app/${tenantSlug}${item.href}`}
                      className="flex items-center gap-3 rounded-md px-2 py-2 text-hub-slate-300 hover:bg-sidebar-active hover:text-white"
                    >
                      <NavIcon name={item.icon} className="h-4 w-4 shrink-0" />
                      <span className="text-body">{navCopy(locale, item.label)}</span>
                    </Link>
                  ))}
                </section>
              ))}
            </div>
            <div className="border-t border-sidebar-active pt-3">
              <LocaleSwitcher locale={locale} label={SHELL_COPY[locale].language} />
              <form method="post" action="/api/auth/logout" className="mt-2">
                <button type="submit" className="text-small text-hub-slate-400 hover:text-white">{SHELL_COPY[locale].signOut}</button>
              </form>
            </div>
          </div>
        </details>
      </header>
      {shortcuts.length > 0 ? (
        <nav
          aria-label={SHELL_COPY[locale].mobileShortcuts}
          className="fixed inset-x-0 bottom-0 z-40 grid border-t border-hub-slate-200 bg-white p-1"
          style={{ gridTemplateColumns: `repeat(${shortcuts.length}, minmax(0, 1fr))` }}
        >
          {shortcuts.map((item) => (
            <Link
              key={item.href}
              href={`/app/${tenantSlug}${item.href}`}
              className="rounded-md px-2 py-2 text-center text-small font-medium text-ink"
            >
              {navCopy(locale, item.label)}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
