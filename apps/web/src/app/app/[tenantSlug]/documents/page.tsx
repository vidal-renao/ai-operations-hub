import { notFound } from 'next/navigation';
import { hasPermission } from '@hub/core';
import { getOrganizationBySlug, withTenant, listDocuments } from '@hub/db';
import { getSession } from '@/lib/auth';
import { getTranslations, getMessages } from '@/lib/i18n';
import { getPlatformText } from '@/lib/platform';
import { TrpcProvider } from '@/lib/trpc/provider';
import { NoAccess } from '@/components/page';
import { UploadPanel } from '@/components/documents/upload-panel';
import { DocumentRow } from '@/components/documents/document-row';
import { ALLOWED_FILE_TYPES } from '@/lib/documents/types';

interface Props {
  params: Promise<{ tenantSlug: string }>;
}

export const dynamic = 'force-dynamic';

export default async function DocumentsPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  // Permissions are checked here as well as in the router: the page reads documents directly (spec 0014, FR-DOCFIX-02/03).
  const session = await getSession({ tenantSlug });
  if (!hasPermission(session.permissions, 'docs.view')) {
    const { t: pt } = await getPlatformText();
    return <NoAccess title={pt('common.no_access')} body={pt('documents.forbidden')} />;
  }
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
    <TrpcProvider>
    <div className="p-6 max-w-4xl">
      <header className="mb-6">
        <h1 className="text-h2 font-bold text-ink">{t('title')}</h1>
        <p className="text-hub-slate-600 mt-1">{t('subtitle').replace('{tenant}', org.name)}</p>
      </header>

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
    </div>
    </TrpcProvider>
  );
}
