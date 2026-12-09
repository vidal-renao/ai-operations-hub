import { requireTenantAccess } from '@/app/app/[tenantSlug]/authorize';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug, withTenant, getTicket, listComments } from '@hub/db';
import { getMspAsset } from '@hub/db';
import { getTranslations } from '@/lib/i18n';
import { mspCrmRouter } from '@/server/routers/msp-crm';
import { linkMspTicketContractAction } from '@/app/app/[tenantSlug]/crm/msp/service-actions';
import { canLinkMspContract } from './msp-contract-access';
import { TrpcProvider } from '@/lib/trpc/provider';
import { TicketForm } from '@/components/itsm/ticket-form';
import { CommentThread } from '@/components/itsm/comment-thread';
import { SummarizeButton } from '@/components/copilot/summarize-button';

interface Props {
  params: Promise<{ tenantSlug: string; ticketId: string }>;
  searchParams?: Promise<{ contractError?: string }>;
}

const STATUS_COLORS: Record<string, string> = {
  open:        'bg-primary-bg text-primary',
  in_progress: 'bg-warning-bg text-warning',
  resolved:    'bg-success/10 text-success',
  closed:      'bg-hub-slate-100 text-hub-slate-600',
};

export default async function TicketDetailPage({ params, searchParams }: Props) {
  const { tenantSlug, ticketId } = await params;
  const session = await requireTenantAccess(tenantSlug, 'itsm.ticket.view');
  const [t, tCrm, org] = await Promise.all([
    getTranslations('itsm.tickets'),
    getTranslations('crm'),
    getOrganizationBySlug(tenantSlug),
  ]);
  if (!org) notFound();

  const ticket = await withTenant(org.id, (db) => getTicket(db, org.id, ticketId));
  if (!ticket || ticket.tenantId !== org.id) notFound();
  const comments = await withTenant(org.id, (db) => listComments(db, org.id, ticketId));
  const initialCommentCount = comments.length;
  const canLinkContract = canLinkMspContract(org.activeModules, session.permissions);
  let contractOptions: Array<{ id: string; title: string; accountId: string }> = [];
  if (canLinkContract) {
    const caller = mspCrmRouter.createCaller({ actorId: session.actorId, tenantSlug: session.tenantSlug, userPermissions: session.permissions });
    const [options, asset] = await Promise.all([
      caller.contracts.options({ tenantSlug: session.tenantSlug }),
      ticket.assetId ? withTenant(org.id, (db) => getMspAsset(db, org.id, ticket.assetId!)) : Promise.resolve(null),
    ]);
    contractOptions = asset?.accountId ? options.filter((contract) => contract.accountId === asset.accountId) : options;
  }
  const query: { contractError?: string } = searchParams ? await searchParams : {};
  const { contractError } = query;

  return (
    <TrpcProvider>
      <div className="p-6 max-w-3xl">
        {/* Back link */}
        <Link
          href={`/app/${tenantSlug}/itsm/tickets`}
          className="text-small text-hub-slate-600 hover:text-ink transition-colors mb-4 inline-block"
          aria-label={t('detail.back')}
        >
          ← {t('detail.back')}
        </Link>

        {/* Ticket header */}
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <p className="text-small text-hub-slate-400 font-mono mb-1">{ticket.ticketNumber}</p>
            <h1 className="text-h2 font-bold text-ink">{ticket.title}</h1>
          </div>
          <span className={`shrink-0 px-3 py-1 rounded-pill text-small font-medium ${STATUS_COLORS[ticket.status] ?? ''}`}>
            {t(`status.${ticket.status}`)}
          </span>
        </div>

        {/* Description */}
        {ticket.description && (
          <div className="mb-8 p-4 rounded-lg bg-surface border border-hub-slate-200 text-body text-ink whitespace-pre-wrap">
            {ticket.description}
          </div>
        )}

        {/* AI Summarize action (T-0405) */}
        <div className="mb-6">
          <SummarizeButton
            tenantSlug={tenantSlug}
            ticketId={ticketId}
            label={t('detail.summarize')}
            successLabel={t('detail.summarize_done')}
            errorLabel={t('detail.summarize_error')}
          />
        </div>

        {/* Edit form */}
        <section aria-label={t('detail.edit')} className="mb-10">
          <h2 className="text-subhead font-semibold text-ink mb-4">{t('detail.edit')}</h2>
          <TicketForm
            tenantSlug={tenantSlug}
            mode="edit"
            ticket={{
              id:          ticket.id,
              title:       ticket.title,
              description: ticket.description ?? '',
              status:      ticket.status,
              priority:    ticket.priority,
            }}
          />
        </section>

        {canLinkContract && (
          <section aria-label={tCrm('msp.contract_link')} className="mb-10">
            <h2 className="text-subhead font-semibold text-ink mb-4">{tCrm('msp.contract_link')}</h2>
            {contractError && <p role="alert" className="text-warning text-small mb-3">
              {tCrm(contractError === 'invalid' ? 'errors.invalid' : 'errors.save_failed')}
            </p>}
            <form action={linkMspTicketContractAction} className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="tenantSlug" value={tenantSlug} />
              <input type="hidden" name="ticketId" value={ticketId} />
              <label className="text-small font-medium">
                {tCrm('msp.contract_link')}
                <select name="contractId" defaultValue={ticket.contractId ?? ''}
                  className="block mt-1 rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body">
                  <option value="">{tCrm('msp.no_contract')}</option>
                  {contractOptions.map((contract) => <option key={contract.id} value={contract.id}>{contract.title}</option>)}
                </select>
              </label>
              <button type="submit" className="rounded-md bg-primary px-4 py-2 font-semibold text-white">{tCrm('save')}</button>
            </form>
          </section>
        )}

        {/* Comments */}
        <section aria-label={t('detail.comments')}>
          <h2 className="text-subhead font-semibold text-ink mb-4">
            {t('detail.comments')} ({comments.length})
          </h2>
          <CommentThread
            tenantSlug={tenantSlug}
            ticketId={ticketId}
            initialCount={initialCommentCount}
          />
        </section>
      </div>
    </TrpcProvider>
  );
}
