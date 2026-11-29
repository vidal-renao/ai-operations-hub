import Link from 'next/link';
import { getTranslations } from '@/lib/i18n';
import { RecordForm } from '@/components/crm/record-form';
import { crmPageQuery, getCrmCaller } from '../../data';
import { saveContactAction } from '../../actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function NewContactPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const { session, caller } = await getCrmCaller(tenantSlug, 'crm.record.manage');
  const accounts = await crmPageQuery(() => caller.accounts.options({ tenantSlug: session.tenantSlug }));
  const t = await getTranslations('crm');
  const { error } = await searchParams;
  return (
    <div className="p-6 max-w-3xl">
      <Link href={`/app/${session.tenantSlug}/crm/contacts`} className="text-primary text-small hover:underline">{t('back')}</Link>
      <h1 className="text-h2 font-bold text-ink my-6">{t('contacts.new')}</h1>
      {error && <p role="alert" className="mb-5 text-warning">{t(error === 'invalid' ? 'errors.invalid' : 'errors.save_failed')}</p>}
      <RecordForm kind="contacts" tenantSlug={session.tenantSlug} accounts={accounts} action={saveContactAction} t={t} />
    </div>
  );
}
