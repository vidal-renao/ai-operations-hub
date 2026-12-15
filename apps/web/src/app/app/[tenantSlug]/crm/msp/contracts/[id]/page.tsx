import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TRPCError } from '@trpc/server';
import { hasPermission } from '@hub/core';
import { getTranslations } from '@/lib/i18n';
import { ContractForm, ContractDetails } from '@/components/crm/msp/contract-form';
import { MspError } from '@/components/crm/msp/error';
import { crmPageQuery } from '../../../data';
import { getMspCaller } from '../../data';
import { saveContractAction } from '../../actions';

interface Props {
  params: Promise<{ tenantSlug: string; id: string }>;
  searchParams: Promise<{ error?: string }>;
}

export default async function MspContractDetailPage({ params, searchParams }: Props) {
  const { tenantSlug, id } = await params;
  const { session, caller, crm } = await getMspCaller(tenantSlug);
  let record;
  try {
    record = await caller.contracts.get({ tenantSlug: session.tenantSlug, id });
  } catch (error) {
    if (error instanceof TRPCError && (error.code === 'NOT_FOUND' || error.code === 'BAD_REQUEST'))
      notFound();
    throw error;
  }
  const canManage = hasPermission(session.permissions, 'crm.record.manage');
  const accounts = canManage
    ? await crmPageQuery(() => crm.accounts.options({ tenantSlug: session.tenantSlug }))
    : [];
  const account = canManage
    ? accounts.find((option) => option.id === record.accountId)
    : await crmPageQuery(() =>
        crm.accounts.get({ tenantSlug: session.tenantSlug, id: record.accountId }),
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
      <h1 className="text-h2 font-bold text-ink my-6">{record.title}</h1>
      <MspError error={(await searchParams).error} t={t} />
      {canManage ? (
        <ContractForm
          tenantSlug={session.tenantSlug}
          record={record}
          accounts={accounts}
          action={saveContractAction}
          t={t}
        />
      ) : (
        <ContractDetails record={record} accountName={account?.name ?? t('no_account')} t={t} />
      )}
    </div>
  );
}
