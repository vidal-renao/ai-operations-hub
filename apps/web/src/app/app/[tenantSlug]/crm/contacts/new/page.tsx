import { getMessages } from '@/lib/i18n';
import { msg } from '@/lib/i18n-client';
import { TrpcProvider } from '@/lib/trpc/provider';
import { isUuid } from '@/lib/crm/list-params';
import type { RawSearchParams } from '@/lib/crm/list-params';
import { getCrmAccess, loadAccountOptions } from '@/lib/crm/server';
import { ContactForm } from '@/components/crm/contact-form';
import { BackLink, ForbiddenNotice, truncatedHint } from '@/components/crm/ui';

interface Props {
  params: Promise<{ tenantSlug: string }>;
  searchParams: Promise<RawSearchParams>;
}

export const dynamic = 'force-dynamic';

export default async function NewContactPage({ params, searchParams }: Props): Promise<React.ReactElement> {
  const { tenantSlug } = await params;
  const [messages, access, raw] = await Promise.all([getMessages('crm'), getCrmAccess(tenantSlug), searchParams]);
  if (!access.canView || !access.canManage) return <ForbiddenNotice messages={messages} manage />;

  const { options, truncated } = await loadAccountOptions(access.caller, tenantSlug);
  const pre = Array.isArray(raw['accountId']) ? raw['accountId'][0] : raw['accountId'];
  const defaultAccountId = pre !== undefined && isUuid(pre) && options.some((o) => o.value === pre) ? pre : undefined;

  return (
    <div className="p-6 max-w-2xl">
      <BackLink href={`/app/${tenantSlug}/crm/contacts`} label={msg(messages, 'contacts.back')} />
      <h1 className="text-h2 font-bold text-ink mb-6">{msg(messages, 'contacts.new')}</h1>
      <TrpcProvider>
        <ContactForm tenantSlug={tenantSlug} messages={messages} accountOptions={options}
          accountHint={truncatedHint(messages, truncated, options.length)}
          {...(defaultAccountId === undefined ? {} : { defaultAccountId })} />
      </TrpcProvider>
    </div>
  );
}
