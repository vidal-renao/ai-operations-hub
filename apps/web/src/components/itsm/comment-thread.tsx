'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { trpc } from '@/lib/trpc/client';
import { msg } from '@/lib/i18n-client';

interface Props {
  tenantSlug: string;
  ticketId:   string;
  /** Pre-rendered count from RSC — shown until client query hydrates. */
  initialCount: number;
  messages: Record<string, unknown>;
}

export function CommentThread({ tenantSlug, ticketId, initialCount, messages }: Props) {
  const [body, setBody]   = useState('');
  const [error, setError] = useState<string | null>(null);

  const { data: comments = [] } = useQuery(
    trpc.itsm.listComments.queryOptions({ tenantSlug, ticketId }),
  );

  const addMutation = useMutation({
    ...trpc.itsm.addComment.mutationOptions(),
    onSuccess: () => setBody(''),
    onError:   () => setError(msg(messages, 'errors.comment_failed')),
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setError(null);
    addMutation.mutate({ tenantSlug, ticketId, body });
  }

  const displayCount = comments.length || initialCount;

  return (
    <div>
      <ul className="space-y-3 mb-6" aria-live="polite" aria-label={msg(messages, 'detail.comments')}>
        {comments.length === 0 && initialCount === 0 && (
          <li className="text-hub-slate-400 text-small py-4">{msg(messages, 'detail.no_comments')}</li>
        )}
        {comments.map((comment) => (
          <li key={comment.id} className="flex gap-3">
            <div
              className="shrink-0 w-8 h-8 rounded-full bg-primary-bg text-primary text-small font-semibold flex items-center justify-center"
              aria-hidden="true"
            >
              {comment.authorId.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1">
              <p className="text-small text-hub-slate-400 mb-1">
                <span className="font-medium text-ink">{comment.authorId}</span>
                {' · '}
                {new Date(comment.createdAt).toLocaleString()}
              </p>
              <p className="text-body text-ink whitespace-pre-wrap">{comment.body}</p>
            </div>
          </li>
        ))}
      </ul>

      <form onSubmit={handleSubmit} className="space-y-3">
        {error && (
          <p role="alert" className="text-small text-red-600 bg-red-50 rounded-md px-3 py-2">
            {error}
          </p>
        )}
        <label htmlFor="comment-body" className="block text-small font-medium text-hub-slate-600">
          {msg(messages, 'detail.add_comment')}
        </label>
        <textarea
          id="comment-body"
          rows={3}
          value={body}
          onChange={e => setBody(e.target.value)}
          placeholder={msg(messages, 'detail.comment_placeholder')}
          className="w-full rounded-md border border-hub-slate-300 px-3 py-2 text-body text-ink focus:outline-none focus:ring-2 focus:ring-primary/50 resize-y"
          aria-label={msg(messages, 'detail.comment_body')}
        />
        <button
          type="submit"
          disabled={addMutation.isPending || !body.trim()}
          className="px-4 py-2 rounded-md bg-primary text-white text-small font-medium hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
          aria-busy={addMutation.isPending}
        >
          {addMutation.isPending ? msg(messages, 'detail.posting_comment') : msg(messages, 'detail.post_comment')}
        </button>
      </form>

      {/* suppress unused var — displayCount used for aria labels in extended UI */}
      <span className="sr-only" aria-live="polite">
        {msg(messages, 'detail.comment_count').replace('{count}', String(displayCount))}
      </span>
    </div>
  );
}
