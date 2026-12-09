import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { HotelNavigation } from '@/components/hotel/navigation';
import { HotelError } from '@/components/hotel/error';
import { crmPageQuery } from '../../crm/data';
import { getHotelCaller } from '../data';
import { setHotelSettingsAction } from '../actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function HotelSettingsPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const { session, caller } = await getHotelCaller(tenantSlug);
  const settings = await crmPageQuery(() =>
    caller.settings.get({ tenantSlug: session.tenantSlug }),
  );
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const t = await getTranslations('hotel');
  return (
    <div className="p-6 max-w-3xl">
      <h1 className="text-h2 font-bold text-ink mb-6">{t('settings.title')}</h1>
      <HotelNavigation tenantSlug={session.tenantSlug} current="settings" t={t} canManage={canManage} />
      <HotelError error={(await searchParams).error} t={t} />
      <p className="text-body text-hub-slate-600 mb-5">{t('settings.help')}</p>
      {canManage ? (
        <form action={setHotelSettingsAction} className="space-y-5 max-w-xl">
          <input type="hidden" name="tenantSlug" value={session.tenantSlug} />
          <div>
            <label htmlFor="hotel-policy" className="block text-small font-medium mb-1">
              {t('settings.pending_policy')}
            </label>
            <select
              id="hotel-policy"
              name="pendingBlocksRoom"
              required
              defaultValue={settings === null ? '' : settings.pendingBlocksRoom ? 'yes' : 'no'}
              className="w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/50"
            >
              <option value="">{t('settings.choose_policy')}</option>
              <option value="yes">{t('settings.blocks')}</option>
              <option value="no">{t('settings.does_not_block')}</option>
            </select>
          </div>
          <div>
            <label htmlFor="hotel-currency" className="block text-small font-medium mb-1">
              {t('settings.currency')}
            </label>
            <input
              id="hotel-currency"
              name="currency"
              list="hotel-currencies"
              maxLength={3}
              pattern="[A-Za-z]{3}"
              defaultValue={settings?.currency ?? ''}
              className="w-full rounded-md border border-hub-slate-300 px-3 py-2 uppercase focus:outline-none focus:ring-2 focus:ring-primary/50"
            />
            <datalist id="hotel-currencies">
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
        <dl className="grid gap-5">
          <div>
            <dt className="text-small text-hub-slate-600 mb-1">{t('settings.pending_policy')}</dt>
            <dd>
              {settings === null
                ? t('settings.unset')
                : t(settings.pendingBlocksRoom ? 'settings.blocks' : 'settings.does_not_block')}
            </dd>
          </div>
          <div>
            <dt className="text-small text-hub-slate-600 mb-1">{t('settings.currency')}</dt>
            <dd>{settings?.currency ?? t('settings.currency_unset')}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
