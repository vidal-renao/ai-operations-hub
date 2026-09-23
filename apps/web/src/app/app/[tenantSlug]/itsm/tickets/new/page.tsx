import { notFound } from 'next/navigation';
import { getOrganizationBySlug, listAssets, withTenant } from '@hub/db';
import { getMessages, getTranslations } from '@/lib/i18n';
import { TrpcProvider } from '@/lib/trpc/provider';
import { TicketForm } from '@/components/itsm/ticket-form';
import { requireTenantPermission } from '@/lib/authorization';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export default async function NewTicketPage({ params }: Props) {
  const { tenantSlug } = await params;
  await requireTenantPermission(tenantSlug, 'itsm.ticket.create');
  const [t, messages, org] = await Promise.all([
    getTranslations('itsm.tickets'),
    getMessages('itsm.tickets'),
    getOrganizationBySlug(tenantSlug),
  ]);
  if (!org) notFound();
  const assets = await withTenant(org.id, (db) => listAssets(db, org.id));

  return (
    <div className="p-6 max-w-2xl">
      <h1 className="text-h2 font-bold text-ink mb-6">{t('new')}</h1>
      <TrpcProvider>
        <TicketForm
          tenantSlug={tenantSlug}
          mode="create"
          messages={messages}
          assets={assets.map((asset) => ({ id: asset.id, name: asset.name, serialNumber: asset.serialNumber }))}
        />
      </TrpcProvider>
    </div>
  );
}
