import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug } from '@hub/db';
import { getTranslations, getMessages } from '@/lib/i18n';
import { TrpcProvider } from '@/lib/trpc/provider';
import { AgentForm } from '@/components/agents/agent-form';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export default async function NewAgentPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  await requireTenantAccess(tenantSlug, 'ai.agents.manage');
  const [t, messages, org] = await Promise.all([
    getTranslations('agents'),
    getMessages('agents'),
    getOrganizationBySlug(tenantSlug),
  ]);
  if (!org) notFound();

  return (
    <div className="p-6 max-w-3xl">
      <Link href={`/app/${tenantSlug}/ai/agents`} className="text-small text-primary">← {t('back')}</Link>
      <h1 className="text-h2 font-bold text-ink mt-1 mb-6">{t('form.new_title')}</h1>
      <TrpcProvider>
        <AgentForm tenantSlug={tenantSlug} messages={messages} />
      </TrpcProvider>
    </div>
  );
}
