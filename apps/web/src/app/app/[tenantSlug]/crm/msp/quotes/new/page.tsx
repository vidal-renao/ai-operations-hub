import Link from 'next/link';
import { getTranslations, getMessages } from '@/lib/i18n';
import { QuoteForm } from '@/components/crm/msp/quote-form';
import { MspError } from '@/components/crm/msp/error';
import { crmPageQuery } from '../../../data';
import { getMspCaller } from '../../data';
import { saveQuoteAction } from '../../actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function NewMspQuotePage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const { session, caller, crm } = await getMspCaller(tenantSlug, 'crm.record.manage');
  const settings = await crmPageQuery(() =>
    caller.settings.get({ tenantSlug: session.tenantSlug }),
  );
  const t = await getTranslations('crm');
  if (!settings)
    return (
      <div className="p-6 max-w-3xl">
        <h1 className="text-h2 font-bold text-ink mb-5">{t('msp.quotes.new')}</h1>
        <p className="text-body mb-4">{t('msp.currency_required')}</p>
        <Link
          href={`/app/${session.tenantSlug}/crm/msp/settings`}
          className="text-primary hover:underline"
        >
          {t('msp.settings.configure')}
        </Link>
      </div>
    );
  const accounts = await crmPageQuery(() =>
    crm.accounts.options({ tenantSlug: session.tenantSlug }),
  );
  const messages = await getMessages('crm.msp');
  return (
    <div className="p-6 max-w-3xl">
      <Link href={`/app/${session.tenantSlug}/crm/msp/quotes`} className="text-small text-primary">
        {t('back')}
      </Link>
      <h1 className="text-h2 font-bold text-ink my-6">{t('msp.quotes.new')}</h1>
      <MspError error={(await searchParams).error} t={t} />
      <QuoteForm
        tenantSlug={session.tenantSlug}
        currency={settings.currency}
        accounts={accounts}
        action={saveQuoteAction}
        t={t}
        messages={messages}
      />
    </div>
  );
}
