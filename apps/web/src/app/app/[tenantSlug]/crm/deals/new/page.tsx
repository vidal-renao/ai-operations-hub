import Link from 'next/link';
import { getTranslations } from '@/lib/i18n';
import { WorkItemForm } from '@/components/crm/work-item-form';
import { crmPageQuery, getCrmCaller } from '../../data';
import { saveDealAction } from '../../work-actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function NewDealPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const { session, caller } = await getCrmCaller(tenantSlug, 'crm.record.manage');
  const [accounts, contacts] = await crmPageQuery(() => Promise.all([
    caller.accounts.options({ tenantSlug: session.tenantSlug }),
    caller.contacts.options({ tenantSlug: session.tenantSlug }),
  ]));
  const t = await getTranslations('crm');
  const { error } = await searchParams;
  return (
    <div className="p-6 max-w-3xl">
      <Link href={`/app/${session.tenantSlug}/crm/deals`} className="text-primary text-small hover:underline">{t('back')}</Link>
      <h1 className="text-h2 font-bold text-ink my-6">{t('deals.new')}</h1>
      {error && <p role="alert" className="mb-5 text-warning">{t(error === 'invalid' ? 'errors.invalid' : 'errors.save_failed')}</p>}
      <WorkItemForm kind="deals" tenantSlug={session.tenantSlug} accounts={accounts.map((account) => ({ id: account.id, label: account.name }))} contacts={contacts.map((contact) => ({ id: contact.id, label: contact.name }))} action={saveDealAction} t={t} />
    </div>
  );
}
