import Link from 'next/link';
import { getTranslations } from '@/lib/i18n';
import { ContractForm } from '@/components/crm/msp/contract-form';
import { MspError } from '@/components/crm/msp/error';
import { crmPageQuery } from '../../../data';
import { getMspCaller } from '../../data';
import { saveContractAction } from '../../actions';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function NewMspContractPage({ params, searchParams }: Props) {
  const { tenantSlug } = await params;
  const { session, caller, crm } = await getMspCaller(tenantSlug, 'crm.record.manage');
  await crmPageQuery(() => caller.settings.get({ tenantSlug: session.tenantSlug }));
  const accounts = await crmPageQuery(() =>
    crm.accounts.options({ tenantSlug: session.tenantSlug }),
  );
  const t = await getTranslations('crm');
  return (
    <div className="p-6 max-w-3xl">
      <Link
        href={`/app/${session.tenantSlug}/crm/msp/contracts`}
        className="text-small text-primary"
      >
        {t('back')}
      </Link>
      <h1 className="text-h2 font-bold text-ink my-6">{t('msp.contracts.new')}</h1>
      <MspError error={(await searchParams).error} t={t} />
      <ContractForm
        tenantSlug={session.tenantSlug}
        accounts={accounts}
        action={saveContractAction}
        t={t}
      />
    </div>
  );
}
