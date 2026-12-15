import Link from 'next/link';
import { DateTimeValue } from '@/components/crm/date-time';
import { minorToMajor } from '@/lib/real-estate-money';
import type { RealEstateSection } from './navigation';
import { VisitDateTimeField } from './date-time-field';

type Option = { id: string; label: string };

export interface RealEstateRecord {
  id: string;
  title?: string;
  address?: string | null;
  propertyType?: string | null;
  bedrooms?: number | null;
  minBedrooms?: number | null;
  notes?: string | null;
  ownerContactId?: string | null;
  contactId?: string | null;
  propertyId?: string | null;
  offerId?: string | null;
  location?: string | null;
  priceMinor?: string | null;
  budgetMinMinor?: string | null;
  budgetMaxMinor?: string | null;
  amountMinor?: string | null;
  currency?: string | null;
  startsAt?: string | null;
  status?: string | null;
}

interface Props {
  section: RealEstateSection;
  tenantSlug: string;
  record?: RealEstateRecord | undefined;
  contacts?: Option[];
  properties?: Option[];
  offers?: Option[];
  currency?: string | null | undefined;
  action: (formData: FormData) => Promise<void>;
  t: (key: string) => string;
}

const inputClass = 'w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50';

function TextField({ name, label, value, required = false, maxLength = 255 }: {
  name: string; label: string; value?: string | null | undefined; required?: boolean; maxLength?: number;
}) {
  return <div><label htmlFor={`re-${name}`} className="mb-1 block text-small font-medium">{label}</label>
    <input id={`re-${name}`} name={name} type="text" required={required} maxLength={maxLength} defaultValue={value ?? ''} className={inputClass} /></div>;
}

function SelectField({ name, label, value, options, required = false, empty }: {
  name: string; label: string; value?: string | null | undefined; options: Option[]; required?: boolean; empty: string;
}) {
  return <div><label htmlFor={`re-${name}`} className="mb-1 block text-small font-medium">{label}</label>
    <select id={`re-${name}`} name={name} defaultValue={value ?? ''} required={required} className={inputClass}>
      <option value="">{empty}</option>
      {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select></div>;
}

function IntegerField({ name, label, value }: { name: string; label: string; value?: number | null | undefined }) {
  return <div><label htmlFor={`re-${name}`} className="mb-1 block text-small font-medium">{label}</label>
    <input id={`re-${name}`} name={name} type="number" min="0" step="1" defaultValue={value ?? ''} className={inputClass} /></div>;
}

function MoneyField({ name, label, minor, currency, required = false }: {
  name: string; label: string; minor?: string | null | undefined; currency: string | null; required?: boolean;
}) {
  return <div><label htmlFor={`re-${name}`} className="mb-1 block text-small font-medium">{label}{currency ? ` (${currency})` : ''}</label>
    <input id={`re-${name}`} name={name} type="text" inputMode="decimal" required={required} maxLength={40}
      defaultValue={minor && currency ? minorToMajor(minor, currency) : ''} disabled={!currency}
      className={inputClass} /></div>;
}

export function RealEstateForm({ section, tenantSlug, record, contacts = [], properties = [], offers = [], currency: settingsCurrency = null, action, t }: Props) {
  const currency = record?.currency ?? settingsCurrency;
  const base = `/app/${tenantSlug}/real-estate/${section}`;
  return <form action={action} className="max-w-2xl space-y-4">
    <input type="hidden" name="tenantSlug" value={tenantSlug} />
    <input type="hidden" name="id" value={record?.id ?? ''} />
    {['properties', 'prospects', 'offers'].includes(section) &&
      <input type="hidden" name="expectedCurrency" value={currency ?? ''} />}
    {section === 'properties' && <>
      <TextField name="title" label={t('title')} value={record?.title} required />
      <TextField name="address" label={t('address')} value={record?.address} maxLength={500} />
      <TextField name="propertyType" label={t('propertyType')} value={record?.propertyType} />
      <IntegerField name="bedrooms" label={t('bedrooms')} value={record?.bedrooms} />
      <SelectField name="ownerContactId" label={t('owner')} value={record?.ownerContactId} options={contacts} empty={t('noSelection')} />
      <MoneyField name="price" label={t('price')} minor={record?.priceMinor} currency={currency} />
    </>}
    {section === 'prospects' && <>
      <SelectField name="contactId" label={t('interested')} value={record?.contactId} options={contacts} required empty={t('noSelection')} />
      <TextField name="location" label={t('location')} value={record?.location} />
      <TextField name="propertyType" label={t('propertyType')} value={record?.propertyType} />
      <IntegerField name="minBedrooms" label={t('minBedrooms')} value={record?.minBedrooms} />
      <MoneyField name="budgetMin" label={t('budgetMin')} minor={record?.budgetMinMinor} currency={currency} />
      <MoneyField name="budgetMax" label={t('budgetMax')} minor={record?.budgetMaxMinor} currency={currency} />
    </>}
    {section === 'visits' && <>
      <SelectField name="propertyId" label={t('property')} value={record?.propertyId} options={properties} required empty={t('noSelection')} />
      <SelectField name="contactId" label={t('interested')} value={record?.contactId} options={contacts} required empty={t('noSelection')} />
      <VisitDateTimeField value={record?.startsAt ?? null} label={t('dateTime')} timeZoneLabel={t('timeZone')} />
    </>}
    {section === 'offers' && <>
      <SelectField name="propertyId" label={t('property')} value={record?.propertyId} options={properties} required empty={t('noSelection')} />
      <SelectField name="contactId" label={t('interested')} value={record?.contactId} options={contacts} required empty={t('noSelection')} />
      <MoneyField name="amount" label={t('amount')} minor={record?.amountMinor} currency={currency} required />
      <div><label htmlFor="re-status" className="mb-1 block text-small font-medium">{t('status')}</label>
        <select id="re-status" name="status" defaultValue={record?.status ?? 'registered'} className={inputClass}>
          <option value="registered">{t('offerRegistered')}</option>
          <option value="accepted">{t('offerAccepted')}</option>
          <option value="rejected">{t('offerRejected')}</option>
        </select></div>
    </>}
    {section === 'operations' && <>
      <SelectField name="propertyId" label={t('property')} value={record?.propertyId} options={properties} required empty={t('noSelection')} />
      <SelectField name="contactId" label={t('interested')} value={record?.contactId} options={contacts} empty={t('noSelection')} />
      <SelectField name="offerId" label={t('offer')} value={record?.offerId} options={offers} empty={t('noSelection')} />
      <div><label htmlFor="re-status" className="mb-1 block text-small font-medium">{t('status')}</label>
        <select id="re-status" name="status" defaultValue={record?.status ?? 'open'} className={inputClass}>
          <option value="open">{t('operationOpen')}</option>
          <option value="closed">{t('operationClosed')}</option>
          <option value="cancelled">{t('operationCancelled')}</option>
        </select></div>
    </>}
    <div><label htmlFor="re-notes" className="mb-1 block text-small font-medium">{t('notes')}</label>
      <textarea id="re-notes" name="notes" rows={5} maxLength={10_000} defaultValue={record?.notes ?? ''} className={inputClass} /></div>
    {!currency && ['properties', 'prospects', 'offers'].includes(section) && <p className="text-small text-hub-slate-600">
      {t('configureCurrency')} <Link href={`/app/${tenantSlug}/real-estate/settings`} className="text-primary underline">{t('settings')}</Link>
    </p>}
    <div className="flex items-center gap-4"><button type="submit" className="rounded-md bg-primary px-4 py-2 font-semibold text-white">{t('save')}</button>
      <Link href={base} className="text-primary text-small hover:underline">{t('cancel')}</Link></div>
  </form>;
}

export function RealEstateDetails({ record, section, contactName, propertyName, offerName, t }: {
  record: RealEstateRecord;
  section: RealEstateSection;
  contactName?: string | undefined;
  propertyName?: string | undefined;
  offerName?: string | undefined;
  t: (key: string) => string;
}) {
  const money = (minor: string | null | undefined) => minor && record.currency ? `${minorToMajor(minor, record.currency)} ${record.currency}` : '—';
  const fields: Array<{ label: string; value: React.ReactNode }> = [];
  if (record.title) fields.push({ label: t('title'), value: record.title });
  if (record.address) fields.push({ label: t('address'), value: record.address });
  if (record.propertyType) fields.push({ label: t('propertyType'), value: record.propertyType });
  if (record.location) fields.push({ label: t('location'), value: record.location });
  if (record.bedrooms !== null && record.bedrooms !== undefined) fields.push({ label: t('bedrooms'), value: record.bedrooms });
  if (record.minBedrooms !== null && record.minBedrooms !== undefined) fields.push({ label: t('minBedrooms'), value: record.minBedrooms });
  if (record.priceMinor) fields.push({ label: t('price'), value: money(record.priceMinor) });
  if (record.budgetMinMinor) fields.push({ label: t('budgetMin'), value: money(record.budgetMinMinor) });
  if (record.budgetMaxMinor) fields.push({ label: t('budgetMax'), value: money(record.budgetMaxMinor) });
  if (record.amountMinor) fields.push({ label: t('amount'), value: money(record.amountMinor) });
  if (contactName) fields.push({ label: t(section === 'properties' ? 'owner' : 'interested'), value: contactName });
  if (propertyName) fields.push({ label: t('property'), value: propertyName });
  if (offerName) fields.push({ label: t('offer'), value: offerName });
  if (record.status) fields.push({ label: t('status'), value: t(`${section === 'offers' ? 'offer' : 'operation'}${record.status[0]!.toUpperCase()}${record.status.slice(1)}`) });
  if (record.startsAt) fields.push({ label: t('dateTime'), value: <DateTimeValue value={record.startsAt} /> });
  fields.push({ label: t('notes'), value: record.notes || '—' });
  return <dl className="grid max-w-2xl gap-4">{fields.map(({ label, value }) => <div key={label}>
    <dt className="mb-1 text-small text-hub-slate-600">{label}</dt><dd className="whitespace-pre-wrap break-words text-body text-ink">{value}</dd>
  </div>)}</dl>;
}
