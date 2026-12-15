import Link from 'next/link';
import { DateTimeValue, DueDateField } from '../date-time';

export interface MspContract {
  id: string;
  accountId: string;
  title: string;
  notes: string | null;
  startsAt: string | null;
  renewsAt: string | null;
  slaMode: 'business_hours' | 'continuous' | 'record_only';
  responseLowMinutes: number | null;
  responseMediumMinutes: number | null;
  responseHighMinutes: number | null;
  responseCriticalMinutes: number | null;
}

interface Props {
  tenantSlug: string;
  record?: MspContract;
  accounts: { id: string; name: string }[];
  action: (formData: FormData) => Promise<void>;
  t: (key: string) => string;
}
const inputClass =
  'w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50';
const priorities = ['Low', 'Medium', 'High', 'Critical'] as const;

export function ContractForm({ tenantSlug, record, accounts, action, t }: Props) {
  return (
    <form action={action} className="space-y-4 max-w-2xl">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="id" value={record?.id ?? ''} />
      <div>
        <label htmlFor="msp-title" className="block text-small font-medium mb-1">
          {t('fields.title')}
        </label>
        <input
          id="msp-title"
          name="title"
          required
          maxLength={255}
          defaultValue={record?.title ?? ''}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="msp-account" className="block text-small font-medium mb-1">
          {t('fields.account')}
        </label>
        <select
          id="msp-account"
          name="accountId"
          required
          defaultValue={record?.accountId ?? ''}
          className={inputClass}
        >
          <option value="">{t('msp.choose_account')}</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <DueDateField
          name="startsAt"
          value={record?.startsAt ?? null}
          label={t('msp.contracts.starts_at')}
          timeZoneLabel={t('time_zone')}
        />
        <DueDateField
          name="renewsAt"
          value={record?.renewsAt ?? null}
          label={t('msp.contracts.renews_at')}
          timeZoneLabel={t('time_zone')}
        />
      </div>
      <fieldset className="rounded-lg border border-hub-slate-200 p-4 space-y-4">
        <legend className="text-subhead font-semibold px-1">{t('msp.contracts.sla_title')}</legend>
        <div>
          <label htmlFor="msp-sla-mode" className="block text-small font-medium mb-1">
            {t('msp.contracts.sla_mode')}
          </label>
          <select
            id="msp-sla-mode"
            name="slaMode"
            required
            defaultValue={record?.slaMode ?? ''}
            className={inputClass}
          >
            <option value="">{t('msp.contracts.choose_sla')}</option>
            {(['business_hours', 'continuous', 'record_only'] as const).map((mode) => (
              <option key={mode} value={mode}>
                {t(`msp.sla.${mode}`)}
              </option>
            ))}
          </select>
        </div>
        <p className="text-small text-hub-slate-600">{t('msp.contracts.response_help')}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {priorities.map((priority) => (
            <div key={priority}>
              <label
                htmlFor={`msp-response-${priority}`}
                className="block text-small font-medium mb-1"
              >
                {t(`msp.priority.${priority.toLowerCase()}`)}
              </label>
              <input
                id={`msp-response-${priority}`}
                name={`response${priority}Minutes`}
                type="number"
                min={1}
                max={10_000_000}
                step={1}
                defaultValue={record?.[`response${priority}Minutes`] ?? ''}
                className={inputClass}
              />
            </div>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="msp-notes" className="block text-small font-medium mb-1">
          {t('fields.notes')}
        </label>
        <textarea
          id="msp-notes"
          name="notes"
          rows={5}
          maxLength={10_000}
          defaultValue={record?.notes ?? ''}
          className={inputClass}
        />
      </div>
      <div className="flex gap-4 items-center">
        <button type="submit" className="rounded-md bg-primary px-4 py-2 text-white font-semibold">
          {t('save')}
        </button>
        <Link
          href={`/app/${tenantSlug}/crm/msp/contracts`}
          className="text-primary text-small hover:underline"
        >
          {t('cancel')}
        </Link>
      </div>
    </form>
  );
}

export function ContractDetails({
  record,
  accountName,
  t,
}: {
  record: MspContract;
  accountName: string;
  t: (key: string) => string;
}) {
  return (
    <dl className="grid gap-5 max-w-2xl">
      <div>
        <dt className="text-small text-hub-slate-600 mb-1">{t('fields.account')}</dt>
        <dd>{accountName}</dd>
      </div>
      <div>
        <dt className="text-small text-hub-slate-600 mb-1">{t('msp.contracts.starts_at')}</dt>
        <dd>{record.startsAt ? <DateTimeValue value={record.startsAt} /> : '—'}</dd>
      </div>
      <div>
        <dt className="text-small text-hub-slate-600 mb-1">{t('msp.contracts.renews_at')}</dt>
        <dd>{record.renewsAt ? <DateTimeValue value={record.renewsAt} /> : '—'}</dd>
      </div>
      <div>
        <dt className="text-small text-hub-slate-600 mb-1">{t('msp.contracts.sla_mode')}</dt>
        <dd>{t(`msp.sla.${record.slaMode}`)}</dd>
      </div>
      {priorities.map((priority) => (
        <div key={priority}>
          <dt className="text-small text-hub-slate-600 mb-1">
            {t(`msp.priority.${priority.toLowerCase()}`)}
          </dt>
          <dd>
            {record[`response${priority}Minutes`] ?? '—'}{' '}
            {record[`response${priority}Minutes`] !== null && t('msp.minutes')}
          </dd>
        </div>
      ))}
      <div>
        <dt className="text-small text-hub-slate-600 mb-1">{t('fields.notes')}</dt>
        <dd className="whitespace-pre-wrap break-words">{record.notes || '—'}</dd>
      </div>
    </dl>
  );
}
