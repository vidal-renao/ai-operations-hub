import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Sidebar } from '@/components/sidebar';
import { resolveNavigation } from '@hub/modules';
import { hubConfig } from '@hub/core';
import { getOrganizationBySlug } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { getMessages } from '@/lib/i18n';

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
      </main>
    </div>
  );
}
