import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import { getTranslations, getMessages } from '@/lib/i18n';
import { QuoteForm, QuoteSummary } from '@/components/crm/msp/quote-form';
import { QuotePricingFields } from '@/components/crm/msp/quote-pricing';
import { MspError } from '@/components/crm/msp/error';
import { crmPageQuery } from '../../../data';
import { getMspCaller } from '../../data';
import { saveQuoteAction, saveQuotePricingAction, setQuoteStatusAction } from '../../actions';

interface Props {
  params: Promise<{ tenantSlug: string; id: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function MspQuoteDetailPage({ params, searchParams }: Props) {
  const { tenantSlug, id } = await params;
  const { session, caller, crm } = await getMspCaller(tenantSlug);
  let record;
  try {
    record = await caller.quotes.get({ tenantSlug: session.tenantSlug, id });
  } catch (error) {
    if (error instanceof TRPCError && (error.code === 'NOT_FOUND' || error.code === 'BAD_REQUEST'))
      notFound();
    throw error;
  }
  const account = await crmPageQuery(() =>
    crm.accounts.get({ tenantSlug: session.tenantSlug, id: record.accountId }),
  );
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const t = await getTranslations('crm');
  const messages = await getMessages('crm.msp');
  const transitionOptions = {
    draft: ['sent'],
    sent: ['accepted', 'rejected'],
    accepted: [],
    rejected: [],
  } as const;
  const transitions = transitionOptions[record.status];
  return (
    <div className="p-6 max-w-4xl space-y-6">
      <div>
        <Link
          href={`/app/${session.tenantSlug}/crm/msp/quotes`}
          className="text-small text-primary"
        >
          {t('back')}
        </Link>
        <h1 className="text-h2 font-bold text-ink mt-5">{record.title}</h1>
      </div>
      <MspError error={(await searchParams).error} t={t} />
      <QuoteSummary record={record} lines={record.lines} accountName={account.name} t={t} />
      {canManage ? (
        <>
          <section className="border-t border-hub-slate-200 pt-6">
            <h2 className="text-h3 font-semibold mb-4">{t('msp.quotes.details')}</h2>
            <QuoteForm
              tenantSlug={session.tenantSlug}
              record={record}
              currency={record.currency}
              action={saveQuoteAction}
              t={t}
              messages={messages}
            />
          </section>
          <section className="border-t border-hub-slate-200 pt-6">
            <h2 className="text-h3 font-semibold mb-4">{t('msp.quotes.pricing_title')}</h2>
            <form action={saveQuotePricingAction} className="space-y-4 max-w-2xl">
              <input type="hidden" name="tenantSlug" value={session.tenantSlug} />
              <input type="hidden" name="id" value={record.id} />
              <QuotePricingFields
                key={`${record.id}:${record.updatedAt}`}
                currency={record.currency}
                initialMode={record.pricingMode}
                initialTotalMinor={record.totalMinor}
                initialLines={record.lines}
                messages={messages}
              />
              <button
                type="submit"
                className="rounded-md bg-primary px-4 py-2 text-white font-semibold"
              >
                {t('save')}
              </button>
            </form>
          </section>
          {transitions.length > 0 && (
            <section className="border-t border-hub-slate-200 pt-6">
              <h2 className="text-h3 font-semibold mb-4">{t('msp.quotes.status_title')}</h2>
              <div className="flex flex-wrap gap-3">
                {transitions.map((status) => (
                  <form key={status} action={setQuoteStatusAction}>
                    <input type="hidden" name="tenantSlug" value={session.tenantSlug} />
                    <input type="hidden" name="id" value={record.id} />
                    <input type="hidden" name="status" value={status} />
                    <button
                      type="submit"
                      className="rounded-md border border-hub-slate-300 px-4 py-2 font-medium"
                    >
                      {t(`msp.transitions.${status}`)}
                    </button>
                  </form>
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <div>
          <h2 className="text-small text-hub-slate-600 mb-1">{t('fields.notes')}</h2>
          <p className="whitespace-pre-wrap break-words">{record.notes || '—'}</p>
        </div>
      )}
    </div>
  );
}
