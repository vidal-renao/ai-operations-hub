import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrganizationBySlug, withTenant, getTicket, listAssets, listComments } from '@hub/db';
import { getMessages, getTranslations } from '@/lib/i18n';
import { TrpcProvider } from '@/lib/trpc/provider';
import { TicketForm } from '@/components/itsm/ticket-form';
import { CommentThread } from '@/components/itsm/comment-thread';
import { SummarizeButton } from '@/components/copilot/summarize-button';
import { requireTenantPermission } from '@/lib/authorization';

interface Props {
  params: Promise<{ tenantSlug: string; ticketId: string }>;
}

const STATUS_COLORS: Record<string, string> = {
  open:        'bg-primary-bg text-primary',
  in_progress: 'bg-warning-bg text-warning',
  resolved:    'bg-success/10 text-success',
  closed:      'bg-hub-slate-100 text-hub-slate-600',
};

export default async function TicketDetailPage({ params }: Props) {
  const { tenantSlug, ticketId } = await params;
  await requireTenantPermission(tenantSlug, 'itsm.ticket.view');
  const [t, messages, org] = await Promise.all([
    getTranslations('itsm.tickets'),
    getMessages('itsm.tickets'),
    getOrganizationBySlug(tenantSlug),
  ]);
  if (!org) notFound();

  const [ticket, comments, assets] = await withTenant(org.id, async (db) =>
    Promise.all([getTicket(db, ticketId), listComments(db, ticketId), listAssets(db, org.id)]),
  );
  if (!ticket) notFound();
  const initialCommentCount = comments.length;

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
              assigneeId:  ticket.assigneeId,
              assetId:     ticket.assetId,
              slaDueAt:    ticket.slaDueAt?.toISOString() ?? null,
              clientId:    ticket.clientId,
              source:      ticket.source,
            }}
            messages={messages}
            assets={assets.map((asset) => ({ id: asset.id, name: asset.name, serialNumber: asset.serialNumber }))}
          />
        </section>

        {/* Comments */}
        <section aria-label={t('detail.comments')}>
          <h2 className="text-subhead font-semibold text-ink mb-4">
            {t('detail.comments')} ({comments.length})
          </h2>
          <CommentThread
            tenantSlug={tenantSlug}
            ticketId={ticketId}
            initialCount={initialCommentCount}
            messages={messages}
          />
        </section>
      </div>
    </TrpcProvider>
  );
}
