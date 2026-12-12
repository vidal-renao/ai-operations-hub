import Link from 'next/link';
import { msg } from '@/lib/i18n-client';
import { fill } from '@/lib/crm/format';
import { totalPages } from '@/lib/crm/list-params';

/** Visible keyboard focus for every interactive element (NFR-CRM-06). */
export const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1';
export const LINK = `text-ink font-medium hover:text-primary transition-colors rounded-sm ${FOCUS}`;
export const BUTTON_PRIMARY = `inline-block px-4 py-2 rounded-md bg-primary text-white text-body font-medium hover:opacity-90 transition-opacity ${FOCUS}`;
export const BUTTON_SECONDARY = `inline-block px-4 py-2 rounded-md border border-hub-slate-300 text-hub-slate-600 text-body hover:border-ink transition-colors ${FOCUS}`;
export const INPUT = `w-full rounded-md border border-hub-slate-300 px-3 py-2 text-body text-ink bg-white ${FOCUS}`;
export const TH = 'px-4 py-3 text-left';

type Messages = Record<string, unknown>;

/** The stage is always shown as text (never colour alone). */
export function StageBadge({ stage, messages }: { stage: string; messages: Messages }): React.ReactElement {
  const tone = stage === 'won' ? 'bg-success/10 text-green-800'
    : stage === 'lost' ? 'bg-hub-slate-100 text-hub-slate-600'
    : 'bg-primary-bg text-primary';
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-pill text-small ${tone}`}>
      {msg(messages, `stage.${stage}`)}
    </span>
  );
}

export function ForbiddenNotice({ messages, manage = false }: { messages: Messages; manage?: boolean }): React.ReactElement {
  return (
    <div className="p-6 max-w-2xl">
      <div className="rounded-lg border border-hub-slate-200 bg-white shadow-card p-6">
        <h1 className="text-h2 font-bold text-ink">{msg(messages, 'common.forbidden_title')}</h1>
        <p className="text-hub-slate-600 mt-2">{msg(messages, manage ? 'forbidden_manage' : 'forbidden')}</p>
      </div>
    </div>
  );
}

export function BackLink({ href, label }: { href: string; label: string }): React.ReactElement {
  return (
    <Link href={href} className={`text-small text-hub-slate-600 hover:text-ink transition-colors mb-4 inline-block rounded-sm ${FOCUS}`}>
      <span aria-hidden="true">← </span>{label}
    </Link>
  );
}

/**
 * Notice for bounded reads (fetchAll). `id` lets the table / select it qualifies reference it via
 * aria-describedby; `totals` is the variant for aggregates that may be incomplete.
 */
export function TruncatedNote({ messages, count, id, totals = false }: {
  messages: Messages; count: number; id?: string; totals?: boolean;
}): React.ReactElement {
  const key = totals ? 'common.truncated_totals' : 'common.truncated';
  return <p id={id} className="text-small text-hub-slate-600 mt-2">{fill(msg(messages, key), { count })}</p>;
}

/** Inline hint (for a select's aria-describedby text) when a bounded read was cut off. */
export function truncatedHint(messages: Messages, truncated: boolean, count: number): string | undefined {
  return truncated ? fill(msg(messages, 'common.truncated'), { count }) : undefined;
}

interface PaginationProps {
  messages: Messages;
  page: number;
  pageSize: number;
  total: number;
  hrefFor: (page: number) => string;
}

/** Server-side pagination controls (FR-CRM-01 AC3). */
export function Pagination({ messages, page, pageSize, total, hrefFor }: PaginationProps): React.ReactElement {
  const pages = totalPages(total, pageSize);
  const cls = `px-3 py-1 rounded-md border border-hub-slate-300 text-small ${FOCUS}`;
  return (
    <nav aria-label={msg(messages, 'common.pagination')} className="flex items-center gap-4 mt-4 text-small text-hub-slate-600">
      <span>{fill(msg(messages, 'common.results'), { total })}</span>
      <span>{fill(msg(messages, 'common.page_of'), { page, pages })}</span>
      {page > 1 && <Link href={hrefFor(page - 1)} rel="prev" className={cls}>{msg(messages, 'common.previous')}</Link>}
      {page < pages && <Link href={hrefFor(page + 1)} rel="next" className={cls}>{msg(messages, 'common.next')}</Link>}
    </nav>
  );
}

/** Label/value pairs as a semantic description list. */
export function DetailList({ items }: { items: { label: string; value: React.ReactNode }[] }): React.ReactElement {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 rounded-lg border border-hub-slate-200 bg-white shadow-card p-4">
      {items.map((it) => (
        <div key={it.label}>
          <dt className="text-small font-medium text-hub-slate-600">{it.label}</dt>
          <dd className="text-body text-ink whitespace-pre-wrap break-words">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}
