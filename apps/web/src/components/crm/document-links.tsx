import Link from 'next/link';
import { attachCrmDocumentAction, detachCrmDocumentAction } from '@/app/app/[tenantSlug]/crm/document-actions';
import type { getCrmDocuments } from '@/app/app/[tenantSlug]/crm/document-data';
import { DateTimeValue } from './date-time';

type DocumentData = NonNullable<Awaited<ReturnType<typeof getCrmDocuments>>>;
type Props = DocumentData & { basePath: string; t: (key: string) => string };

function LinkScope({ tenantSlug, targetType, targetId }: Pick<DocumentData, 'tenantSlug' | 'targetType' | 'targetId'>) {
  return <>
    <input type="hidden" name="tenantSlug" value={tenantSlug} />
    <input type="hidden" name="targetType" value={targetType} />
    <input type="hidden" name="targetId" value={targetId} />
  </>;
}

export function CrmDocumentLinks(props: Props) {
  const { linked, available, canManage, basePath, t, query, linkedPage, availablePage, linkedHasNext, availableHasNext } = props;
  const scope = { tenantSlug: props.tenantSlug, targetType: props.targetType, targetId: props.targetId };
  function pageHref(nextLinkedPage: number, nextAvailablePage: number): string {
    const search = new URLSearchParams();
    if (nextLinkedPage > 0) search.set('documentsPage', String(nextLinkedPage));
    if (nextAvailablePage > 0) search.set('documentPage', String(nextAvailablePage));
    if (query) search.set('documentQuery', query);
    const suffix = search.toString();
    return `${basePath}${suffix ? `?${suffix}` : ''}#crm-documents`;
  }
  const linkedIds = new Set(linked.map((link) => link.documentId));
  return (
    <section id="crm-documents" className="mt-10 border-t border-hub-slate-200 pt-6">
      <header className="flex flex-wrap gap-4 items-center justify-between mb-4">
        <h2 className="text-h3 font-semibold text-ink">{t('documents.title')}</h2>
        <Link href={`/app/${props.tenantSlug}/documents`} className="text-small text-primary hover:underline">{t('documents.open')}</Link>
      </header>
      {props.error && <p role="alert" className="text-warning text-body mb-4">{t(props.error === 'invalid' ? 'errors.invalid' : 'errors.save_failed')}</p>}
      {linked.length === 0 ? <p className="text-body text-hub-slate-600">{t('documents.empty')}</p> : (
        <ul className="divide-y divide-hub-slate-200">
          {linked.map((link) => <li key={link.id} className="flex items-center justify-between gap-4 py-3">
            <div className="min-w-0"><p className="font-medium break-words">{link.filename}</p><p className="text-small text-hub-slate-600"><DateTimeValue value={link.createdAt} /></p></div>
            {canManage && <form action={detachCrmDocumentAction}>
              <LinkScope {...scope} /><input type="hidden" name="linkId" value={link.id} />
              <button type="submit" className="text-small text-primary hover:underline" aria-label={`${t('documents.detach')} ${link.filename}`}>{t('documents.detach')}</button>
            </form>}
          </li>)}
        </ul>
      )}
      {(linkedPage > 0 || linkedHasNext) && <nav aria-label={t('documents.linked_pagination')} className="flex justify-between mt-4 text-small">
        {linkedPage > 0 ? <Link href={pageHref(linkedPage - 1, availablePage)} className="text-primary">{t('previous')}</Link> : <span />}
        {linkedHasNext && <Link href={pageHref(linkedPage + 1, availablePage)} className="text-primary">{t('next')}</Link>}
      </nav>}
      {canManage && <div className="mt-6">
        <h3 className="text-subhead font-semibold mb-3">{t('documents.attach_title')}</h3>
        <form method="get" action={`${basePath}#crm-documents`} className="flex gap-3 items-end max-w-xl mb-4">
          <div className="flex-1"><label htmlFor="crm-document-search" className="block text-small mb-1">{t('documents.search_label')}</label>
            <input id="crm-document-search" name="documentQuery" type="search" maxLength={320} defaultValue={query} className="w-full rounded-md border border-hub-slate-300 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/50" />
          </div>
          <button type="submit" className="rounded-md border border-hub-slate-300 px-4 py-2 font-medium">{t('search')}</button>
        </form>
        {available.length === 0 ? <p className="text-body text-hub-slate-600">{t('documents.no_available')}</p> : <ul className="divide-y divide-hub-slate-200">
          {available.map((document) => <li key={document.id} className="flex justify-between items-center gap-4 py-3">
            <span className="break-words">{document.filename}</span>
            {linkedIds.has(document.id) ? <span className="text-small text-hub-slate-600">{t('documents.linked')}</span> : <form action={attachCrmDocumentAction}>
              <LinkScope {...scope} /><input type="hidden" name="documentId" value={document.id} />
              <button type="submit" className="text-small text-primary hover:underline" aria-label={`${t('documents.attach')} ${document.filename}`}>{t('documents.attach')}</button>
            </form>}
          </li>)}
        </ul>}
        {(availablePage > 0 || availableHasNext) && <nav aria-label={t('documents.available_pagination')} className="flex justify-between mt-4 text-small">
          {availablePage > 0 ? <Link href={pageHref(linkedPage, availablePage - 1)} className="text-primary">{t('previous')}</Link> : <span />}
          {availableHasNext && <Link href={pageHref(linkedPage, availablePage + 1)} className="text-primary">{t('next')}</Link>}
        </nav>}
      </div>}
    </section>
  );
}
