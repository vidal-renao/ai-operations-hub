import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Sidebar } from '@/components/sidebar';
import { resolveNavigation } from '@hub/modules';
import { hubConfig } from '@hub/core';
import { getOrganizationBySlug } from '@/lib/db';
import { getSession } from '@/lib/auth';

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

  const sections = resolveNavigation({
    activeModules: tenant.activeModules,
    userPermissions,
    config: hubConfig,
  });

  return (
    <div className="flex min-h-screen">
      <Sidebar sections={sections} tenantSlug={tenantSlug} tenantName={tenant.name} />
      <main className="flex-1 bg-surface overflow-auto min-h-screen">
        {children}
      </main>
    </div>
  );
}
