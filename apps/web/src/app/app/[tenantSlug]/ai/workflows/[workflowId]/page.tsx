import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug, withTenant, getWorkflow } from '@hub/db';
import { getTranslations, getMessages } from '@/lib/i18n';
import { TrpcProvider } from '@/lib/trpc/provider';
import { WorkflowBuilder } from '@/components/workflows/builder';

interface Props {
  params: Promise<{ tenantSlug: string; workflowId: string }>;
}

export default async function WorkflowBuilderPage({ params }: Props) {
  const { tenantSlug, workflowId } = await params;
  await requireTenantAccess(tenantSlug, 'ai.workflows.manage');
  const [t, messages, org] = await Promise.all([
    getTranslations('workflows'),
    getMessages('workflows'),
    getOrganizationBySlug(tenantSlug),
  ]);
  if (!org) notFound();

  const wf = await withTenant(org.id, (db) => getWorkflow(db, org.id, workflowId));
  if (!wf || wf.tenantId !== org.id) notFound();

  return (
    <div className="px-6 py-6">
      <div className="mb-4">
        <Link href={`/app/${tenantSlug}/ai/workflows`} className="text-small text-primary">
          ← {t('builder.back')}
        </Link>
        <h1 className="text-subhead font-semibold text-ink mt-1">{wf.name}</h1>
        {wf.description && <p className="text-small text-hub-slate-400">{wf.description}</p>}
      </div>

      <TrpcProvider>
        <WorkflowBuilder
          tenantSlug={tenantSlug}
          workflowId={wf.id}
          initialGraph={wf.graph}
          messages={messages}
        />
      </TrpcProvider>
    </div>
  );
}
