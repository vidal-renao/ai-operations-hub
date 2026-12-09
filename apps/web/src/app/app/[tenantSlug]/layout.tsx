import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Sidebar } from '@/components/sidebar';
import { resolveNavigation } from '@hub/modules';
import { hubConfig } from '@hub/core';
import { getOrganizationBySlug } from '@/lib/db';
import { getSession } from '@/lib/auth';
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

  // Authorization comes from the single getSession() seam (demo owner until T-0105 SSO).
  const { permissions: userPermissions } = getSession({ tenantSlug });

  const messages = await getMessages('platform');
  const { t } = await getPlatformText();
  const sections = resolveNavigation({
    activeModules: tenant.activeModules,
    userPermissions,
    config: hubConfig,
  });

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Sidebar sections={sections} tenantSlug={tenantSlug} tenantName={tenant.name} messages={messages} />
      <main className="flex-1 min-w-0 bg-surface overflow-auto md:min-h-screen">
        {children}
        <AppFooter appName={t('common.app_name')} version={t('common.version', { version: APP_VERSION })} copyright={t('common.copyright')} />
      </main>
    </div>
  );
}
