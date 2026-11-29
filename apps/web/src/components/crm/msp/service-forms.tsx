import { DueDateField } from '../date-time';

const inputClass = 'w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink';
type Translate = (key: string) => string;

export interface MspAssetRecord {
  id: string;
  name: string;
  type: string;
  serialNumber: string | null;
  accountId: string | null;
}

export function MspAssetForm({ tenantSlug, accounts, record, action, t }: {
  tenantSlug: string;
  accounts: readonly { id: string; name: string }[];
  record?: MspAssetRecord;
  action: (formData: FormData) => Promise<void>;
  t: Translate;
}) {
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="id" value={record?.id ?? ''} />
      <label className="block text-small font-medium">{t('fields.account')}
        <select name="accountId" defaultValue={record?.accountId ?? ''} required className={inputClass}>
          <option value="" disabled>{t('msp.choose_account')}</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
      </label>
      <label className="block text-small font-medium">{t('fields.name')}
        <input name="name" defaultValue={record?.name ?? ''} required maxLength={255} className={inputClass} />
      </label>
      <label className="block text-small font-medium">{t('msp.assets.type')}
        <input name="type" defaultValue={record?.type ?? ''} required maxLength={64} className={inputClass} />
      </label>
      <label className="block text-small font-medium">{t('msp.assets.serial')}
        <input name="serialNumber" defaultValue={record?.serialNumber ?? ''} maxLength={255} className={inputClass} />
      </label>
      <button type="submit" className="rounded-md bg-primary px-4 py-2 font-semibold text-white">{t('save')}</button>
    </form>
  );
}

export interface MspMaintenanceRecord {
  id: string;
  assetId: string;
  title: string;
  scheduledAt: string;
  notes: string | null;
}

export function MspMaintenanceForm({ tenantSlug, assets, record, action, t }: {
  tenantSlug: string;
  assets: readonly { id: string; name: string }[];
  record?: MspMaintenanceRecord;
  action: (formData: FormData) => Promise<void>;
  t: Translate;
}) {
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="id" value={record?.id ?? ''} />
      <label className="block text-small font-medium">{t('msp.maintenance.asset')}
        <select name="assetId" defaultValue={record?.assetId ?? ''} required className={inputClass}>
          <option value="" disabled>{t('msp.choose_asset')}</option>
          {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
        </select>
      </label>
      <label className="block text-small font-medium">{t('fields.title')}
        <input name="title" defaultValue={record?.title ?? ''} required maxLength={255} className={inputClass} />
      </label>
      <DueDateField name="scheduledAt" value={record?.scheduledAt ?? null}
        label={t('msp.maintenance.scheduled_at')} timeZoneLabel={t('time_zone')} />
      <label className="block text-small font-medium">{t('fields.notes')}
        <textarea name="notes" defaultValue={record?.notes ?? ''} maxLength={10_000} rows={4} className={inputClass} />
      </label>
      <button type="submit" className="rounded-md bg-primary px-4 py-2 font-semibold text-white">{t('save')}</button>
    </form>
  );
}
