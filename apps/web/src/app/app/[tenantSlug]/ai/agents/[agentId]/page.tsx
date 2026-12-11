import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug, withTenant, getAgent } from '@hub/db';
import { getTranslations, getMessages } from '@/lib/i18n';
import { TrpcProvider } from '@/lib/trpc/provider';
import { AgentForm } from '@/components/agents/agent-form';
import { AgentTestPanel } from '@/components/agents/agent-test-panel';

interface Props {
  params: Promise<{ tenantSlug: string; agentId: string }>;
}

export default async function AgentDetailPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug, agentId } = await params;
  await requireTenantAccess(tenantSlug, 'ai.agents.manage');
  const [t, messages, org] = await Promise.all([
    getTranslations('agents'),
    getMessages('agents'),
    getOrganizationBySlug(tenantSlug),
  ]);
  if (!org) notFound();

  const agent = await withTenant(org.id, (db) => getAgent(db, org.id, agentId));
  if (!agent || agent.tenantId !== org.id) notFound();

  const initial = {
    id:           agent.id,
    name:         agent.name,
    specialty:    agent.specialty,
    objective:    agent.objective,
    model:        agent.model,
    systemPrompt: agent.systemPrompt,
    tools:        agent.tools,
    permissions:  agent.permissions,
    channels:     agent.channels,
  };

  return (
    <div className="p-6 max-w-3xl">
      <Link href={`/app/${tenantSlug}/ai/agents`} className="text-small text-primary">← {t('back')}</Link>
      <h1 className="text-h2 font-bold text-ink mt-1 mb-6">{agent.name}</h1>

      <TrpcProvider>
        <AgentForm tenantSlug={tenantSlug} messages={messages} agent={initial} />
        <hr className="my-8 border-hub-slate-200" />
        <AgentTestPanel tenantSlug={tenantSlug} agentId={agent.id} messages={messages} />
      </TrpcProvider>
    </div>
  );
}
