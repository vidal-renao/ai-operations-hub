import Link from 'next/link';
import type { NavSection } from '@hub/modules';
import { NavIcon } from './nav-icon';
import { MobileNav } from './mobile-nav';
import { AccountMenu } from './account-menu';
import type { AccountMenuProps } from './account-menu';
import { makeT, navLabel, sectionLabel } from '@/lib/platform-text';

interface SidebarProps {
  sections: NavSection[];
  tenantSlug: string;
  tenantName: string;
  /** Messages of the `platform` namespace (server-resolved for the request locale). */
  messages: Record<string, unknown>;
  /** Present only in AUTH_MODE=entra: switch organisation / sign out. */
  account?: Pick<AccountMenuProps, 'canSwitch' | 'signOut'> | undefined;
}

function NavList({ sections, tenantSlug, messages }: Pick<SidebarProps, 'sections' | 'tenantSlug' | 'messages'>) {
  return (
    <>
      {sections.map(section => (
        <div key={section.bucket} className="mb-2">
          {section.bucket !== 'home' && (
            <p className="px-4 pt-3 pb-1 text-small text-hub-slate-400 uppercase tracking-widest font-semibold">
              {sectionLabel(messages, section.bucket, section.label)}
            </p>
          )}
          {section.items.map(item => (
            <Link
              key={item.href}
              href={`/app/${tenantSlug}${item.href}`}
              className="flex items-center gap-3 mx-2 px-3 py-2 rounded-md text-hub-slate-400 hover:text-white hover:bg-sidebar-active transition-colors"
            >
              <NavIcon name={item.icon} className="w-4 h-4 shrink-0" />
              <span className="text-body">{navLabel(messages, item.href, item.label)}</span>
            </Link>
          ))}
        </div>
      ))}
    </>
  );
}

export function Sidebar({ sections, tenantSlug, tenantName, messages, account }: SidebarProps) {
  const t = makeT(messages);
  const accountMenu = (position: 'top' | 'bottom') => account && (
    <AccountMenu
      canSwitch={account.canSwitch}
      signOut={account.signOut}
      position={position}
      labels={{ aria: t('account.aria'), switchOrg: t('account.switch_org'), signOut: t('account.sign_out') }}
    />
  );
  const navLabelText = t('nav.aria') || 'Main navigation';
  return (
    <>
      {/* Small screens: top bar with a collapsible menu */}
      <MobileNav tenantName={tenantName} menuLabel={t('nav.menu') || 'Menu'} closeLabel={t('nav.close') || 'Close menu'}>
        {accountMenu('top')}
        <nav aria-label={navLabelText} className="pt-2">
          <NavList sections={sections} tenantSlug={tenantSlug} messages={messages} />
        </nav>
      </MobileNav>

      {/* md and up: fixed sidebar */}
      <nav
        className="hidden md:flex w-60 min-h-screen bg-ink flex-col shrink-0"
        aria-label={navLabelText}
      >
        <div className="px-4 py-5 border-b border-sidebar-active">
          <span className="text-white text-subhead font-semibold truncate block leading-tight">
            {tenantName}
          </span>
          <span className="text-hub-slate-400 text-small">{t('common.app_name')}</span>
        </div>
        <div className="flex-1 py-3 overflow-y-auto">
          <NavList sections={sections} tenantSlug={tenantSlug} messages={messages} />
        </div>
        {accountMenu('bottom')}
      </nav>
    </>
  );
}
