import { getMessages } from '@/lib/i18n';
import { msg } from '@/lib/i18n-client';
import { TrpcProvider } from '@/lib/trpc/provider';
import { getCrmAccess } from '@/lib/crm/server';
import { AccountForm } from '@/components/crm/account-form';
import { BackLink, ForbiddenNotice } from '@/components/crm/ui';

interface Props { params: Promise<{ tenantSlug: string }> }

export const dynamic = 'force-dynamic';

export default async function NewAccountPage({ params }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const [messages, access] = await Promise.all([getMessages('crm'), getCrmAccess(tenantSlug)]);
  if (!access.canView || !access.canManage) return <ForbiddenNotice messages={messages} manage />;

  return (
    <div className="p-6 max-w-2xl">
      <BackLink href={`/app/${tenantSlug}/crm/accounts`} label={msg(messages, 'accounts.back')} />
      <h1 className="text-h2 font-bold text-ink mb-6">{msg(messages, 'accounts.new')}</h1>
      <TrpcProvider>
        <AccountForm tenantSlug={tenantSlug} messages={messages} />
      </TrpcProvider>
    </div>
  );
}
