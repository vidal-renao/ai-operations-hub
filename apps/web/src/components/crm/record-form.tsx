import Link from 'next/link';

export interface CrmRecord {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  accountId?: string | null;
}

interface Props {
  kind: 'contacts' | 'accounts';
  tenantSlug: string;
  record?: CrmRecord;
  accounts?: { id: string; name: string }[];
  action: (formData: FormData) => Promise<void>;
  t: (key: string) => string;
}

const inputClass = 'w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50';

export function RecordForm({ kind, tenantSlug, record, accounts = [], action, t }: Props) {
  return (
    <form action={action} className="space-y-4 max-w-2xl">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="id" value={record?.id ?? ''} />
      <div>
        <label htmlFor="crm-name" className="block text-small font-medium mb-1">{t('fields.name')}</label>
        <input id="crm-name" name="name" type="text" maxLength={255} autoComplete={kind === 'contacts' ? 'name' : 'organization'} required defaultValue={record?.name ?? ''} className={inputClass} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="crm-email" className="block text-small font-medium mb-1">{t('fields.email')}</label>
          <input id="crm-email" name="email" type="email" maxLength={320} autoComplete="email" defaultValue={record?.email ?? ''} className={inputClass} />
        </div>
        <div>
          <label htmlFor="crm-phone" className="block text-small font-medium mb-1">{t('fields.phone')}</label>
          <input id="crm-phone" name="phone" type="tel" maxLength={64} autoComplete="tel" defaultValue={record?.phone ?? ''} className={inputClass} />
        </div>
      </div>
      {kind === 'contacts' && (
        <div>
          <label htmlFor="crm-account" className="block text-small font-medium mb-1">{t('fields.account')}</label>
          <select id="crm-account" name="accountId" defaultValue={record?.accountId ?? ''} className={inputClass}>
            <option value="">{t('no_account')}</option>
            {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
          </select>
        </div>
      )}
      <div>
        <label htmlFor="crm-notes" className="block text-small font-medium mb-1">{t('fields.notes')}</label>
        <textarea id="crm-notes" name="notes" rows={5} maxLength={10_000} defaultValue={record?.notes ?? ''} className={inputClass} />
      </div>
      <div className="flex gap-4 items-center">
        <button type="submit" className="rounded-md bg-primary px-4 py-2 text-white font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">{t('save')}</button>
        <Link href={`/app/${tenantSlug}/crm/${kind}`} className="text-primary text-small hover:underline">{t('cancel')}</Link>
      </div>
    </form>
  );
}

export function RecordDetails({ record, accountName, t }: {
  record: CrmRecord;
  accountName?: string;
  t: (key: string) => string;
}) {
  const fields = [
    { label: t('fields.name'), value: record.name },
    { label: t('fields.email'), value: record.email },
    { label: t('fields.phone'), value: record.phone },
    ...(accountName !== undefined ? [{ label: t('fields.account'), value: accountName }] : []),
    { label: t('fields.notes'), value: record.notes },
  ];
  return (
    <dl className="grid gap-5 max-w-2xl">
      {fields.map((field) => (
        <div key={field.label}>
          <dt className="text-small text-hub-slate-600 mb-1">{field.label}</dt>
          <dd className="text-body text-ink whitespace-pre-wrap break-words">{field.value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}
