import Link from 'next/link';
import { getTranslations } from '@/lib/i18n';
import { RecordForm } from '@/components/crm/record-form';
import { crmPageQuery, getCrmCaller } from '../../data';
import { saveAccountAction } from '../../actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function NewAccountPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const { session, caller } = await getCrmCaller(tenantSlug, 'crm.record.manage');
  await crmPageQuery(() => caller.accounts.list({ tenantSlug: session.tenantSlug, limit: 1 }));
  const t = await getTranslations('crm');
  const { error } = await searchParams;
  return (
    <div className="p-6 max-w-3xl">
      <Link href={`/app/${session.tenantSlug}/crm/accounts`} className="text-primary text-small hover:underline">{t('back')}</Link>
      <h1 className="text-h2 font-bold text-ink my-6">{t('accounts.new')}</h1>
      {error && <p role="alert" className="mb-5 text-warning">{t(error === 'invalid' ? 'errors.invalid' : 'errors.save_failed')}</p>}
      <RecordForm kind="accounts" tenantSlug={session.tenantSlug} action={saveAccountAction} t={t} />
    </div>
  );
}
