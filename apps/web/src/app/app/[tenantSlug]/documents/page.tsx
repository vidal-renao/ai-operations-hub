import { hasPermission } from '@hub/core';
import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import { TrpcProvider } from '@/lib/trpc/provider';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug, withTenant, listDocuments } from '@hub/db';
import { getTranslations, getMessages } from '@/lib/i18n';
import { UploadPanel } from '@/components/documents/upload-panel';
import { DocumentRow } from '@/components/documents/document-row';
import { ALLOWED_FILE_TYPES } from '@/lib/documents/types';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export const dynamic = 'force-dynamic';

export default async function DocumentsPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const session = await requireTenantAccess(tenantSlug, 'docs.view');
  const canManage = hasPermission(session.permissions, 'docs.manage');
  const [t, messages, org] = await Promise.all([
    getTranslations('documents'),
    getMessages('documents'),
    getOrganizationBySlug(tenantSlug),
  ]);
  if (!org) notFound();

  const documents = await withTenant(org.id, (db) => listDocuments(db, org.id));
  const accept = ALLOWED_FILE_TYPES.flatMap((ft) => ft.extensions.map((e) => `.${e}`)).join(',');

  return (
    <div className="p-6 max-w-4xl">
      <header className="mb-6">
        <h1 className="text-h2 font-bold text-ink">{t('title')}</h1>
        <p className="text-hub-slate-600 mt-1">{t('subtitle').replace('{tenant}', org.name)}</p>
      </header>

      <TrpcProvider>
      {canManage && (
        <div className="mb-6">
          <UploadPanel tenantSlug={tenantSlug} messages={messages} accept={accept} />
        </div>
      )}

      {documents.length === 0 ? (
        <p className="text-hub-slate-600 py-12 text-center rounded-lg border border-hub-slate-200 bg-white">
          {t('empty')}
        </p>
      ) : (
        <ul className="grid gap-3">
          {documents.map((doc) => (
            <DocumentRow key={doc.id} tenantSlug={tenantSlug} messages={messages} canManage={canManage} doc={{
              id: doc.id,
              filename: doc.filename,
              mime: doc.mime,
              sizeBytes: doc.sizeBytes,
              docType: doc.docType,
              status: doc.status,
              error: doc.error,
              extracted: doc.extracted,
              createdAt: doc.createdAt.toISOString(),
            }} />
          ))}
        </ul>
      )}
      </TrpcProvider>
    </div>
  );
}
