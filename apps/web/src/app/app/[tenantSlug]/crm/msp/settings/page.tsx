import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { MspNavigation } from '@/components/crm/msp/navigation';
import { MspError } from '@/components/crm/msp/error';
import { crmPageQuery } from '../../data';
import { getMspCaller } from '../data';
import { setMspCurrencyAction } from '../actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function MspSettingsPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const { session, caller } = await getMspCaller(tenantSlug);
  const settings = await crmPageQuery(() =>
    caller.settings.get({ tenantSlug: session.tenantSlug }),
  );
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const t = await getTranslations('crm');
  return (
    <div className="p-6 max-w-3xl">
      <h1 className="text-h2 font-bold text-ink mb-6">{t('msp.settings.title')}</h1>
      <MspNavigation tenantSlug={session.tenantSlug} current="settings" t={t} canManage={canManage}
        showService={hasPermission(session.permissions, 'itsm.asset.manage')} />
      <MspError error={(await searchParams).error} t={t} />
      <p className="text-body text-hub-slate-600 mb-5">{t('msp.settings.help')}</p>
      {canManage ? (
        <form action={setMspCurrencyAction} className="space-y-4 max-w-sm">
          <input type="hidden" name="tenantSlug" value={session.tenantSlug} />
          <div>
            <label htmlFor="msp-currency" className="block text-small font-medium mb-1">
              {t('msp.settings.currency')}
            </label>
            <input
              id="msp-currency"
              name="currency"
              list="msp-currencies"
              required
              maxLength={3}
              pattern="[A-Za-z]{3}"
              defaultValue={settings?.currency ?? ''}
              className="w-full rounded-md border border-hub-slate-300 px-3 py-2 uppercase focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            <datalist id="msp-currencies">
              {Intl.supportedValuesOf('currency').map((currency) => (
                <option key={currency} value={currency} />
              ))}
            </datalist>
          </div>
          <button
            type="submit"
            className="rounded-md bg-primary px-4 py-2 text-white font-semibold"
          >
            {t('save')}
          </button>
        </form>
      ) : (
        <p className="text-body">{settings?.currency ?? t('msp.settings.unset')}</p>
      )}
    </div>
  );
}
