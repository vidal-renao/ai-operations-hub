import Link from 'next/link';
import { getMessages } from '@/lib/i18n';
import { msg } from '@/lib/i18n-client';
import { TrpcProvider } from '@/lib/trpc/provider';
import { isUuid } from '@/lib/crm/list-params';
import type { RawSearchParams } from '@/lib/crm/list-params';
import { getCrmAccess, loadAccountOptions, loadContactOptions } from '@/lib/crm/server';
import { DealForm } from '@/components/crm/deal-form';
import { BackLink, ForbiddenNotice, LINK, truncatedHint } from '@/components/crm/ui';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<RawSearchParams>;
}

export const dynamic = 'force-dynamic';

export default async function NewDealPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const [messages, access, raw] = await Promise.all([getMessages('crm'), getCrmAccess(tenantSlug), searchParams]);
  if (!access.canView || !access.canManage) return <ForbiddenNotice messages={messages} manage />;

  const [accounts, contacts] = await Promise.all([
    loadAccountOptions(access.caller, tenantSlug),
    loadContactOptions(access.caller, tenantSlug),
  ]);
  const pre = Array.isArray(raw['accountId']) ? raw['accountId'][0] : raw['accountId'];
  const defaultAccountId = pre !== undefined && isUuid(pre) && accounts.options.some((o) => o.value === pre) ? pre : undefined;

  return (
    <div className="p-6 max-w-2xl">
      <BackLink href={`/app/${tenantSlug}/crm/deals`} label={msg(messages, 'deals.back')} />
      <h1 className="text-h2 font-bold text-ink mb-6">{msg(messages, 'deals.new')}</h1>
      {accounts.options.length === 0 ? (
        <p className="text-hub-slate-600">
          {msg(messages, 'deals.need_account')}{' '}
          <Link href={`/app/${tenantSlug}/crm/accounts/new`} className={LINK}>{msg(messages, 'accounts.new')}</Link>
        </p>
      ) : (
        <TrpcProvider>
          <DealForm tenantSlug={tenantSlug} messages={messages} accountOptions={accounts.options} contactOptions={contacts.options}
            accountHint={truncatedHint(messages, accounts.truncated, accounts.options.length)}
            contactHint={truncatedHint(messages, contacts.truncated, contacts.options.length)}
            {...(defaultAccountId === undefined ? {} : { defaultAccountId })} />
        </TrpcProvider>
      )}
    </div>
  );
}
