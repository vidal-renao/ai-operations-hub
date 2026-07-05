'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
interface CreateMode {
  mode: 'create';
  tenantSlug: string;
  ticket?: undefined;
}

interface EditMode {
  mode: 'edit';
  tenantSlug: string;
  ticket: {
    id: string;
    title: string;
    description: string | null;
    status: string;
    priority: string;
  };
}

type Props = CreateMode | EditMode;

const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
const STATUSES   = ['open', 'in_progress', 'resolved', 'closed'] as const;

const PRIORITY_LABELS: Record<typeof PRIORITIES[number], string> = {
  low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical',
};
const STATUS_LABELS: Record<typeof STATUSES[number], string> = {
  open: 'Open', in_progress: 'In Progress', resolved: 'Resolved', closed: 'Closed',
};

export function TicketForm({ tenantSlug, mode, ticket }: Props) {
  const router = useRouter();

  const [title, setTitle]             = useState(ticket?.title ?? '');
  const [description, setDescription] = useState(ticket?.description ?? '');
  const [priority, setPriority]       = useState<typeof PRIORITIES[number]>(
    (ticket?.priority as typeof PRIORITIES[number]) ?? 'medium',
  );
  const [status, setStatus] = useState<typeof STATUSES[number]>(
    (ticket?.status as typeof STATUSES[number]) ?? 'open',
  );
  const [error, setError] = useState<string | null>(null);

  const createMutation = useMutation({
    ...trpc.itsm.createTicket.mutationOptions(),
    onSuccess: (t) => router.push(`/app/${tenantSlug}/itsm/tickets/${String(t.id)}`),
    onError:   () => setError('Failed to create ticket. Please try again.'),
  });
  const updateMutation = useMutation({
    ...trpc.itsm.updateTicket.mutationOptions(),
    onSuccess: () => router.refresh(),
    onError:   () => setError('Failed to save changes. Please try again.'),
  });

  const isPending = createMutation.isPending || updateMutation.isPending;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode === 'create') {
      createMutation.mutate({ tenantSlug, title, description, priority });
    } else {
      updateMutation.mutate({ tenantSlug, id: ticket.id, title, description, status, priority });
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error && (
        <p role="alert" className="text-small text-red-600 bg-red-50 rounded-md px-3 py-2">
          {error}
        </p>
      )}

      <div>
        <label htmlFor="tf-title" className="block text-small font-medium text-hub-slate-600 mb-1">
          Title <span aria-hidden="true">*</span>
        </label>
        <input
          id="tf-title"
          type="text"
          required
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="Brief description of the issue"
          className="w-full rounded-md border border-hub-slate-300 px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary"
          aria-required="true"
        />
      </div>

      <div>
        <label htmlFor="tf-description" className="block text-small font-medium text-hub-slate-600 mb-1">
          Description
        </label>
        <textarea
          id="tf-description"
          rows={5}
          value={description}
          onChange={e => setDescription(e.target.value)}
          placeholder="Steps to reproduce, expected vs actual behaviour…"
          className="w-full rounded-md border border-hub-slate-300 px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary resize-y"
        />
      </div>

      <div className="flex gap-4 flex-wrap">
        <div className="flex-1 min-w-36">
          <label htmlFor="tf-priority" className="block text-small font-medium text-hub-slate-600 mb-1">
            Priority
          </label>
          <select
            id="tf-priority"
            value={priority}
            onChange={e => setPriority(e.target.value as typeof PRIORITIES[number])}
            className="w-full rounded-md border border-hub-slate-300 px-3 py-2 text-body text-ink bg-white focus:outline-none focus:ring-2 focus:ring-primary/50"
          >
            {PRIORITIES.map(p => (
              <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>
            ))}
          </select>
        </div>

        {mode === 'edit' && (
          <div className="flex-1 min-w-36">
            <label htmlFor="tf-status" className="block text-small font-medium text-hub-slate-600 mb-1">
              Status
            </label>
            <select
              id="tf-status"
              value={status}
              onChange={e => setStatus(e.target.value as typeof STATUSES[number])}
              className="w-full rounded-md border border-hub-slate-300 px-3 py-2 text-body text-ink bg-white focus:outline-none focus:ring-2 focus:ring-primary/50"
            >
              {STATUSES.map(s => (
                <option key={s} value={s}>{STATUS_LABELS[s]}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="flex gap-3 pt-2">
        <button
          type="submit"
          disabled={isPending || !title.trim()}
          className="px-5 py-2 rounded-md bg-primary text-white text-body font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
          aria-busy={isPending}
        >
          {isPending
            ? (mode === 'create' ? 'Creating…' : 'Saving…')
            : (mode === 'create' ? 'Create Ticket' : 'Save Changes')}
        </button>
        <button
          type="button"
          onClick={() => router.back()}
          className="px-5 py-2 rounded-md border border-hub-slate-300 text-hub-slate-600 text-body hover:border-ink transition-colors"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
