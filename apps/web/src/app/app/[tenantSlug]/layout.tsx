import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Sidebar } from '@/components/sidebar';
import { resolveNavigation } from '@hub/modules';
import { hubConfig } from '@hub/core';
import { getOrganizationBySlug } from '@/lib/db';
import { requireTenantAccess } from './authorize';

interface TenantLayoutProps {
  children: ReactNode;
  params: Promise<{ tenantSlug: string }>;
}

export default async function TenantLayout({ children, params }: TenantLayoutProps) {
  const { tenantSlug } = await params;
  const session = await requireTenantAccess(tenantSlug);
  const tenant = await getOrganizationBySlug(tenantSlug);

  if (!tenant) notFound();

  const { permissions: userPermissions } = session;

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
