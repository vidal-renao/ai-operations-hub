import type { ReactNode } from 'react';
import { notFound, redirect } from 'next/navigation';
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
  const session = await getSession({ tenantSlug });

  if (!session) {
    redirect(`/login?next=${encodeURIComponent(`/app/${tenantSlug}/dashboard`)}`);
  }
  if (!session.tenantAuthorized) notFound();

  const tenant = await getOrganizationBySlug(tenantSlug);
  if (!tenant) notFound();

  const sections = resolveNavigation({
    activeModules: tenant.activeModules,
    userPermissions: session.permissions,
    config: hubConfig,
  });

  return (
    <div className="flex min-h-screen">
      <Sidebar
        sections={sections}
        tenantSlug={tenantSlug}
        tenantName={tenant.name}
        locale={session.locale === 'es' || session.locale === 'de' ? session.locale : 'en'}
        memberships={session.memberships.map((membership) => ({
          tenantSlug: membership.tenantSlug,
          tenantName: membership.tenantName,
        }))}
      />
      <main className="flex-1 bg-surface overflow-auto min-h-screen">
        {children}
      </main>
    </div>
  );
}
