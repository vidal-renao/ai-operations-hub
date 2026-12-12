import type { ReactNode } from 'react';
import { notFound, redirect } from 'next/navigation';
import { Sidebar } from '@/components/sidebar';
import { resolveNavigation } from '@hub/modules';
import { hubConfig } from '@hub/core';
import { getOrganizationBySlug } from '@/lib/db';
import { listUserTenants } from '@hub/db';
import { getSession } from '@/lib/auth';
import { parseAuthMode } from '@/lib/auth-session';
import { signOutAction } from '@/app/auth-actions';
import { getMessages } from '@/lib/i18n';
import { getPlatformText } from '@/lib/platform';
import { AppFooter } from '@/components/app-footer';

const APP_VERSION = process.env['NEXT_PUBLIC_APP_VERSION'] ?? '0.0.0';

interface TenantLayoutProps {
  children: ReactNode;
  params: Promise<{ tenantSlug: string }>;
}

export default async function TenantLayout({ children, params }: TenantLayoutProps) {
  const { tenantSlug } = await params;
  const tenant = await getOrganizationBySlug(tenantSlug);

  if (!tenant) notFound();

  // Authorization comes from the single getSession() seam (AUTH_MODE: demo owner, or the real
  // session + membership in entra mode). A non-member gets the same 404 as an unknown tenant.
  const session = await getSession({ tenantSlug });
  if (!session.authenticated) redirect('/login');
  if (!session.member) notFound();
  const userPermissions = session.permissions;

  // Account menu (switch organisation / sign out) exists only with real sessions.
  const account = parseAuthMode(process.env['AUTH_MODE']) === 'entra'
    ? { canSwitch: (await listUserTenants(session.actorId)).length > 1, signOut: signOutAction }
    : undefined;

  const messages = await getMessages('platform');
  const { t } = await getPlatformText();
  const sections = resolveNavigation({
    activeModules: tenant.activeModules,
    userPermissions,
    config: hubConfig,
  });

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar sections={sections} tenantSlug={tenantSlug} tenantName={tenant.name} messages={messages} account={account} />
      <main className="flex-1 min-w-0 bg-surface overflow-auto md:min-h-screen">
        {children}
        <AppFooter appName={t('common.app_name')} version={t('common.version', { version: APP_VERSION })} copyright={t('common.copyright')} />
      </main>
    </div>
  );
}
