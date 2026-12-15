import Link from 'next/link';
import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { getRealEstateCaller, realEstatePageQuery } from '../data';
import { setRealEstateCurrencyAction } from '../actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}

export default async function RealEstateSettingsPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const { session, caller } = await getRealEstateCaller(tenantSlug);
  const settings = await realEstatePageQuery(() => caller.settings.get({ tenantSlug: session.tenantSlug }));
  const t = await getTranslations('realEstate');
  const { error, saved } = await searchParams;
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  return <div className="max-w-2xl p-6">
    <Link href={`/app/${session.tenantSlug}/real-estate/properties`} className="text-primary text-small hover:underline">{t('back')}</Link>
    <h1 className="my-6 text-h2 font-bold text-ink">{t('settings')}</h1>
    <p className="mb-5 text-hub-slate-600">{t('currencyExplanation')}</p>
    {error && <p role="alert" className="mb-5 text-warning">{t(error === 'invalid' ? 'invalid' : 'saveFailed')}</p>}
    {saved && <p role="status" className="mb-5 text-hub-slate-600">{t('currencySaved')}</p>}
    {canManage ? <form action={setRealEstateCurrencyAction} className="space-y-4">
      <input type="hidden" name="tenantSlug" value={session.tenantSlug} />
      <div><label htmlFor="real-estate-currency" className="mb-1 block text-small font-medium">{t('currency')}</label>
        <input id="real-estate-currency" name="currency" type="text" required minLength={3} maxLength={3}
          autoCapitalize="characters" defaultValue={settings?.currency ?? ''} placeholder="EUR"
          className="w-32 rounded-md border border-hub-slate-300 bg-white px-3 py-2 uppercase" /></div>
      <button type="submit" className="rounded-md bg-primary px-4 py-2 font-semibold text-white">{t('save')}</button>
    </form> : <p>{settings?.currency ?? t('currencyMissing')}</p>}
  </div>;
}
