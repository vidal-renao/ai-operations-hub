import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug } from '@hub/db';
import { getTranslations } from '@/lib/i18n';
import { TrpcProvider } from '@/lib/trpc/provider';
import { TicketForm } from '@/components/itsm/ticket-form';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export default async function NewTicketPage({ params }: Props) {
  const { tenantSlug } = await params;
  await requireTenantAccess(tenantSlug, 'itsm.ticket.create');
  const [t, org] = await Promise.all([
    getTranslations('itsm.tickets'),
    getOrganizationBySlug(tenantSlug),
  ]);
  if (!org) notFound();

  return (
    <div className="p-6 max-w-2xl">
      <h1 className="text-h2 font-bold text-ink mb-6">{t('new')}</h1>
      <TrpcProvider>
        <TicketForm tenantSlug={tenantSlug} mode="create" />
      </TrpcProvider>
    </div>
  );
}
