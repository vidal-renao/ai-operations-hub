import Link from 'next/link';
import { DateTimeValue, DueDateField } from './date-time';

export interface CrmDeal {
  id: string;
  title: string;
  notes: string | null;
  accountId: string | null;
  contactId: string | null;
}

export interface CrmTask {
  id: string;
  title: string;
  notes: string | null;
  dueAt: string | null;
  completed: boolean;
  dealId: string | null;
}

type RelationOption = { id: string; label: string };
interface CommonProps {
  tenantSlug: string;
  action: (formData: FormData) => Promise<void>;
  t: (key: string) => string;
}
type Props = CommonProps & (
  { kind: 'deals'; record?: CrmDeal; accounts: RelationOption[]; contacts: RelationOption[] }
  | { kind: 'tasks'; record?: CrmTask; deals: RelationOption[] }
);

const inputClass = 'w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50';

function RelationField({ name, label, value, options, emptyLabel }: {
  name: string; label: string; value: string | null; options: RelationOption[]; emptyLabel: string;
}) {
  return (
    <div>
      <label htmlFor={`crm-${name}`} className="block text-small font-medium mb-1">{label}</label>
      <select id={`crm-${name}`} name={name} defaultValue={value ?? ''} className={inputClass}>
        <option value="">{emptyLabel}</option>
        {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    </div>
  );
}

export function WorkItemForm(props: Props) {
  const { kind, tenantSlug, record, action, t } = props;
  return (
    <form action={action} className="space-y-4 max-w-2xl">
      <input type="hidden" name="tenantSlug" value={tenantSlug} />
      <input type="hidden" name="id" value={record?.id ?? ''} />
      <div>
        <label htmlFor="crm-title" className="block text-small font-medium mb-1">{t('fields.title')}</label>
        <input id="crm-title" name="title" type="text" maxLength={255} required defaultValue={record?.title ?? ''} className={inputClass} />
      </div>
      {props.kind === 'deals' ? (
        <>
          <RelationField name="accountId" label={t('fields.account')} value={props.record?.accountId ?? null} options={props.accounts} emptyLabel={t('no_account')} />
          <RelationField name="contactId" label={t('fields.contact')} value={props.record?.contactId ?? null} options={props.contacts} emptyLabel={t('no_contact')} />
        </>
      ) : (
        <>
          <RelationField name="dealId" label={t('fields.deal')} value={props.record?.dealId ?? null} options={props.deals} emptyLabel={t('no_deal')} />
          <DueDateField value={props.record?.dueAt ?? null} label={t('fields.due_at')} timeZoneLabel={t('time_zone')} />
          <label className="flex gap-3 items-center text-body">
            <input name="completed" type="checkbox" value="1" defaultChecked={props.record?.completed ?? false} className="accent-primary h-4 w-4" />
            {t('tasks.completed')}
          </label>
        </>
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

export function WorkItemDetails({ record, accountName, contactName, dealName, t }: {
  record: CrmDeal | CrmTask;
  accountName?: string;
  contactName?: string;
  dealName?: string;
  t: (key: string) => string;
}) {
  const relations = [
    ...(accountName !== undefined ? [{ label: t('fields.account'), value: accountName }] : []),
    ...(contactName !== undefined ? [{ label: t('fields.contact'), value: contactName }] : []),
    ...(dealName !== undefined ? [{ label: t('fields.deal'), value: dealName }] : []),
  ];
  return (
    <dl className="grid gap-5 max-w-2xl">
      {relations.map((field) => <div key={field.label}><dt className="text-small text-hub-slate-600 mb-1">{field.label}</dt><dd className="text-body text-ink">{field.value}</dd></div>)}
      {'completed' in record && (
        <>
          <div><dt className="text-small text-hub-slate-600 mb-1">{t('fields.status')}</dt><dd>{t(record.completed ? 'tasks.completed' : 'tasks.pending')}</dd></div>
          <div><dt className="text-small text-hub-slate-600 mb-1">{t('fields.due_at')}</dt><dd>{record.dueAt ? <DateTimeValue value={record.dueAt} /> : t('no_due_date')}</dd></div>
        </>
      )}
      <div><dt className="text-small text-hub-slate-600 mb-1">{t('fields.notes')}</dt><dd className="text-body text-ink whitespace-pre-wrap break-words">{record.notes || '—'}</dd></div>
    </dl>
  );
}
