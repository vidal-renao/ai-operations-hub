'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';

export interface TicketAssetOption {
  id: string;
  name: string;
  serialNumber: string | null;
}

interface TicketDraft {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  assigneeId: string | null;
  assetId: string | null;
  slaDueAt: string | null;
  clientId: string | null;
  source: string;
}

interface SharedProps {
  tenantSlug: string;
  assets: TicketAssetOption[];
  messages: Record<string, unknown>;
}

interface CreateMode extends SharedProps {
  mode: 'create';
  ticket?: undefined;
}

interface EditMode extends SharedProps {
  mode: 'edit';
  ticket: TicketDraft;
}

type Props = CreateMode | EditMode;
type Priority = 'low' | 'medium' | 'high' | 'critical';
type Status = 'open' | 'in_progress' | 'resolved' | 'closed';
type Source = 'portal' | 'email' | 'api' | 'workflow';

const PRIORITIES: Priority[] = ['low', 'medium', 'high', 'critical'];
const STATUSES: Status[] = ['open', 'in_progress', 'resolved', 'closed'];
const SOURCES: Source[] = ['portal', 'email', 'api', 'workflow'];

function toLocalDateTime(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function TicketForm({ tenantSlug, mode, ticket, assets, messages }: Props) {
  const router = useRouter();
  const [title, setTitle] = useState(ticket?.title ?? '');
  const [description, setDescription] = useState(ticket?.description ?? '');
  const [priority, setPriority] = useState<Priority>((ticket?.priority as Priority) ?? 'medium');
  const [status, setStatus] = useState<Status>((ticket?.status as Status) ?? 'open');
  const [assigneeId, setAssigneeId] = useState(ticket?.assigneeId ?? '');
  const [assetId, setAssetId] = useState(ticket?.assetId ?? '');
  const [slaDueAt, setSlaDueAt] = useState(toLocalDateTime(ticket?.slaDueAt));
  const [clientId, setClientId] = useState(ticket?.clientId ?? '');
  const [source, setSource] = useState<Source>((ticket?.source as Source) ?? 'portal');
  const [error, setError] = useState<string | null>(null);

  const createMutation = useMutation({
    ...trpc.itsm.createTicket.mutationOptions(),
    onSuccess: (created) => router.push(`/app/${tenantSlug}/itsm/tickets/${String(created.id)}`),
    onError: () => setError(msg(messages, 'errors.create_failed')),
  });
  const updateMutation = useMutation({
    ...trpc.itsm.updateTicket.mutationOptions(),
    onSuccess: () => router.refresh(),
    onError: () => setError(msg(messages, 'errors.update_failed')),
  });

  const isPending = createMutation.isPending || updateMutation.isPending;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const isoDueAt = slaDueAt ? new Date(slaDueAt).toISOString() : null;
    if (mode === 'create') {
      createMutation.mutate({
        tenantSlug,
        title: title.trim(),
        description,
        priority,
        source,
        ...(emptyToNull(assigneeId) ? { assigneeId: emptyToNull(assigneeId) as string } : {}),
        ...(assetId ? { assetId } : {}),
        ...(isoDueAt ? { slaDueAt: isoDueAt } : {}),
        ...(emptyToNull(clientId) ? { clientId: emptyToNull(clientId) as string } : {}),
      });
      return;
    }
    updateMutation.mutate({
      tenantSlug,
      id: ticket.id,
      title: title.trim(),
      description,
      status,
      priority,
      assigneeId: emptyToNull(assigneeId),
      assetId: assetId || null,
      slaDueAt: isoDueAt,
      clientId: emptyToNull(clientId),
      source,
    });
  }

  const inputClass = 'mt-1 w-full rounded-md border border-hub-slate-300 bg-white px-3 py-2 text-body text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/40';

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {error ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-small text-red-700">{error}</p> : null}

      <label className="block" htmlFor="tf-title">
        <span className="text-small font-medium text-hub-slate-600">{msg(messages, 'form.title_label')} *</span>
        <input id="tf-title" required value={title} onChange={(event) => setTitle(event.target.value)} placeholder={msg(messages, 'form.title_placeholder')} className={inputClass} />
      </label>

      <label className="block" htmlFor="tf-description">
        <span className="text-small font-medium text-hub-slate-600">{msg(messages, 'form.description_label')}</span>
        <textarea id="tf-description" rows={5} value={description} onChange={(event) => setDescription(event.target.value)} placeholder={msg(messages, 'form.description_placeholder')} className={`${inputClass} resize-y`} />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block" htmlFor="tf-priority">
          <span className="text-small font-medium text-hub-slate-600">{msg(messages, 'form.priority_label')}</span>
          <select id="tf-priority" value={priority} onChange={(event) => setPriority(event.target.value as Priority)} className={inputClass}>
            {PRIORITIES.map((value) => <option key={value} value={value}>{msg(messages, `priority.${value}`)}</option>)}
          </select>
        </label>
        {mode === 'edit' ? (
          <label className="block" htmlFor="tf-status">
            <span className="text-small font-medium text-hub-slate-600">{msg(messages, 'form.status_label')}</span>
            <select id="tf-status" value={status} onChange={(event) => setStatus(event.target.value as Status)} className={inputClass}>
              {STATUSES.map((value) => <option key={value} value={value}>{msg(messages, `status.${value}`)}</option>)}
            </select>
          </label>
        ) : null}
        <label className="block" htmlFor="tf-source">
          <span className="text-small font-medium text-hub-slate-600">{msg(messages, 'form.source_label')}</span>
          <select id="tf-source" value={source} onChange={(event) => setSource(event.target.value as Source)} className={inputClass}>
            {SOURCES.map((value) => <option key={value} value={value}>{msg(messages, `source.${value}`)}</option>)}
          </select>
        </label>
        <label className="block" htmlFor="tf-sla">
          <span className="text-small font-medium text-hub-slate-600">{msg(messages, 'form.sla_due_label')}</span>
          <input id="tf-sla" type="datetime-local" value={slaDueAt} onChange={(event) => setSlaDueAt(event.target.value)} className={inputClass} />
        </label>
        <label className="block" htmlFor="tf-assignee">
          <span className="text-small font-medium text-hub-slate-600">{msg(messages, 'form.assignee_label')}</span>
          <input id="tf-assignee" value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)} className={inputClass} />
        </label>
        <label className="block" htmlFor="tf-client">
          <span className="text-small font-medium text-hub-slate-600">{msg(messages, 'form.client_label')}</span>
          <input id="tf-client" value={clientId} onChange={(event) => setClientId(event.target.value)} className={inputClass} />
        </label>
        <label className="block sm:col-span-2" htmlFor="tf-asset">
          <span className="text-small font-medium text-hub-slate-600">{msg(messages, 'form.asset_label')}</span>
          <select id="tf-asset" value={assetId} onChange={(event) => setAssetId(event.target.value)} className={inputClass}>
            <option value="">{msg(messages, 'form.no_asset')}</option>
            {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name}{asset.serialNumber ? ` · ${asset.serialNumber}` : ''}</option>)}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-3 pt-2">
        <button type="submit" disabled={isPending || !title.trim()} className="rounded-md bg-primary px-5 py-2 font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50" aria-busy={isPending}>
          {isPending ? msg(messages, mode === 'create' ? 'form.creating' : 'form.saving') : msg(messages, mode === 'create' ? 'form.submit_create' : 'form.submit_update')}
        </button>
        <button type="button" onClick={() => router.back()} className="rounded-md border border-hub-slate-300 px-5 py-2 text-hub-slate-600 transition-colors hover:border-ink">
          {msg(messages, 'form.cancel')}
        </button>
      </div>
    </form>
  );
}
